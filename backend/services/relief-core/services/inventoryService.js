export function createInventoryService({ config, repositories, cache, serviceClient, logger, events }) {
  const { inventory } = repositories;
  const summaryKey = (region, category) =>
    cache.key(`inventory:summary:${region || 'all'}:${category || 'all'}`);

  async function invalidate(region, category) {
    await cache.del(summaryKey(region, category));
    await cache.del(summaryKey(region, 'all'));
    await cache.del(summaryKey('all', 'all'));
  }

  async function upsert(ngoId, input, actorId) {
    let region = input.region;
    if (!region) {
      try {
        const ngo = await serviceClient.getNgo(ngoId);
        region = ngo.region;
      } catch (err) {
        logger.warn('Could not resolve NGO region for inventory', { ngoId, error: err.message });
      }
    }
    const existing = await inventory.get(ngoId, input.category);
    const mode = input.mode === 'ADD' ? 'ADD' : 'SET';
    const beforeAvailable = existing?.availableQuantity || 0;
    const targetAvailable = mode === 'ADD' ? beforeAvailable + input.availableQuantity : input.availableQuantity;
    const record = await inventory.put({
      ngoId,
      category: input.category,
      region: region || '',
      availableQuantity: targetAvailable,
      reservedQuantity: existing?.reservedQuantity || 0,
      createdAt: existing?.createdAt,
    });
    await inventory.addHistory({
      ngoId,
      category: input.category,
      action: mode === 'ADD' ? 'RESTOCK' : 'SET',
      mode,
      quantity: targetAvailable - beforeAvailable,
      beforeAvailable,
      afterAvailable: targetAvailable,
      actorId: actorId || 'system',
    });
    await invalidate(region, input.category);
    logger.info('Inventory upserted', { ngoId, category: input.category, mode, available: targetAvailable });
    return record;
  }

  async function getNgoInventory(ngoId) {
    return inventory.listByNgo(ngoId);
  }

  async function getItem(ngoId, category) {
    return inventory.get(ngoId, category);
  }

  async function regionalSummary(region, category) {
    const cacheK = summaryKey(region, category);
    const cached = await cache.get(cacheK, null);
    if (cached) return cached;
    const all = await inventory.scanAll();
    const filtered = all.filter(
      (i) => (!region || i.region === region) && (!category || i.category === category),
    );
    const totals = {};
    for (const item of filtered) {
      const c = item.category;
      totals[c] = totals[c] || { category: c, available: 0, reserved: 0 };
      totals[c].available += item.availableQuantity || 0;
      totals[c].reserved += item.reservedQuantity || 0;
    }
    const result = { region: region || 'all', category: category || 'all', totals, items: filtered };
    await cache.set(cacheK, result);
    return result;
  }

  async function reserve(ngoId, category, quantity, meta = {}) {
    const result = await inventory.reserve(ngoId, category, quantity, meta);
    if (result.ok) await invalidate(meta.region, category);
    return result;
  }

  async function release(ngoId, category, quantity, meta = {}) {
    const result = await inventory.release(ngoId, category, quantity, meta);
    if (result.ok) await invalidate(meta.region, category);
    return result;
  }

  async function fulfill(ngoId, category, quantity, meta = {}) {
    const result = await inventory.fulfill(ngoId, category, quantity, meta);
    if (result.ok) await invalidate(meta.region, category);
    return result;
  }

  async function checkLowInventory() {
    const threshold = Number(config.lowInventoryThreshold ?? process.env.LOW_INVENTORY_THRESHOLD ?? 5);
    const windowMinutes = Number(config.lowInventoryAlertWindowMinutes ?? 360);
    const windowMs = Math.max(1, windowMinutes) * 60 * 1000;
    const windowBucket = Math.floor(Date.now() / windowMs);
    const all = await inventory.scanAll();
    const low = all.filter((i) => (i.availableQuantity || 0) <= threshold);
    if (events) {
      for (const item of low) {
        await events.publishNotification({
          event: 'LOW_INVENTORY',
          eventId: `LOW_INVENTORY:${item.ngoId}:${item.category}:${windowBucket}`,
          recipientId: item.ngoId,
          recipientRole: 'NGO',
          message: `${item.category} stock in ${item.region || 'your region'} is low (${item.availableQuantity || 0} available)`,
          category: item.category,
          region: item.region || '',
          availableQuantity: item.availableQuantity || 0,
          windowMinutes,
        }).catch((err) => logger.warn('Low inventory notification failed', { error: err.message }));
      }
    }
    logger.info('Low inventory check complete', { checked: all.length, alerts: low.length, threshold });
    return { checked: all.length, alerts: low.length, threshold, windowMinutes, items: low };
  }

  return { upsert, getNgoInventory, getItem, regionalSummary, reserve, release, fulfill, checkLowInventory };
}
