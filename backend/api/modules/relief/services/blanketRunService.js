import { randomUUID } from 'node:crypto';
import { httpError } from '../lib/http.js';
import { haversineKm } from '../lib/geo.js';
import {
  assignmentLastProgressAt,
  normalizeVolunteerId,
} from './assignmentService.js';

const ACTIVE_ASSIGNMENT_STATES = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'];
const BOARD_ROLES = ['ADMIN', 'NGO', 'VOLUNTEER'];

function threshold(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function timestampMs(value) {
  const ms = Date.parse(value || '');
  return Number.isFinite(ms) ? ms : null;
}

function minutesSince(value, nowMs) {
  const ms = timestampMs(value);
  if (ms === null) return null;
  return Math.max(0, Math.floor((nowMs - ms) / 60000));
}

function isOlderThan(value, nowMs, minutes) {
  const ms = timestampMs(value);
  if (ms === null) return true;
  return nowMs - ms >= minutes * 60000;
}

function laterTimestamp(current, candidate) {
  const currentMs = timestampMs(current);
  const candidateMs = timestampMs(candidate);
  if (candidateMs === null) return current || null;
  if (currentMs === null || candidateMs > currentMs) return candidate;
  return current;
}

function earlierTimestamp(current, candidate) {
  const currentMs = timestampMs(current);
  const candidateMs = timestampMs(candidate);
  if (candidateMs === null) return current || null;
  if (currentMs === null || candidateMs < currentMs) return candidate;
  return current;
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function distanceTo(origin, target) {
  if (!origin || !target) return null;
  if (!finiteNumber(origin.latitude) || !finiteNumber(origin.longitude)) return null;
  if (!finiteNumber(target.latitude) || !finiteNumber(target.longitude)) return null;
  return haversineKm(origin, target);
}

export function createBlanketRunService({
  config = {},
  repositories,
  volunteers,
  serviceClient,
  matching,
  inventoryService,
  assignmentService,
  events,
  auditRepo,
  logger,
}) {
  const { requests, assignments, recommendations } = repositories;

  async function audit(actor, action, entry) {
    if (!auditRepo?.log) return;
    await auditRepo.log({
      actorId: actor?.userId || 'system',
      actorRole: actor?.role || 'SYSTEM',
      action,
      entityType: 'RELIEF_REQUEST',
      ...entry,
    }).catch((err) => logger?.warn?.('Blanket Run audit failed', { error: err.message, action }));
  }

  async function notify(body) {
    if (!events?.publishNotification) return;
    await events.publishNotification(body)
      .catch((err) => logger?.warn?.('Blanket Run notification failed', { error: err.message, event: body.event }));
  }

  async function loadNgoMap(ngoIds) {
    const map = new Map();
    await Promise.all([...new Set(ngoIds.filter(Boolean))].map(async (ngoId) => {
      try {
        const ngo = await serviceClient.getNgo(ngoId);
        if (ngo) map.set(ngoId, ngo);
      } catch (err) {
        logger?.warn?.('Blanket Run NGO lookup failed', { error: err.message, ngoId });
      }
    }));
    return map;
  }

  function ngoSummary(ngoId, ngo, fallbackRegion = '') {
    return {
      ngoId,
      name: ngo?.name || 'NGO',
      region: ngo?.region || fallbackRegion || '',
    };
  }

  async function findSuggestedVolunteer({ region, origin, activeAssignees }) {
    if (!region) return null;
    let candidates = [];
    try {
      candidates = await serviceClient.getVolunteers(region, 'AVAILABLE');
    } catch (err) {
      logger?.warn?.('Blanket Run volunteer suggestion failed', { error: err.message, region });
      return null;
    }
    const available = (candidates || [])
      .filter((volunteer) => {
        if (!volunteer?.volunteerId) return false;
        if (volunteer.availability && volunteer.availability !== 'AVAILABLE') return false;
        if (volunteer.reservedForRequestId) return false;
        return !activeAssignees.has(normalizeVolunteerId(volunteer.volunteerId));
      })
      .map((volunteer) => {
        const point = {
          latitude: Number(volunteer.latitude),
          longitude: Number(volunteer.longitude),
        };
        return {
          name: volunteer.name || 'Available volunteer',
          region: volunteer.region || region,
          distanceKm: distanceTo(origin, point),
        };
      })
      .sort((a, b) => {
        const aDistance = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const bDistance = b.distanceKm ?? Number.POSITIVE_INFINITY;
        return aDistance - bDistance || a.name.localeCompare(b.name);
      });
    return available[0] || null;
  }

  async function findSuggestedNgo({ origin, category, quantity, currentNgoId, region }) {
    if (!origin) return null;
    let nearby = [];
    try {
      nearby = await serviceClient.getNearbyNgos({
        latitude: origin.latitude,
        longitude: origin.longitude,
        region,
        category,
        status: 'VERIFIED',
        radiusKm: 100,
      });
    } catch (err) {
      logger?.warn?.('Blanket Run NGO suggestion failed', { error: err.message, category });
      return null;
    }
    const candidates = (nearby || []).filter((ngo) => ngo?.ngoId && ngo.ngoId !== currentNgoId);
    const stocked = await Promise.all(candidates.map(async (ngo) => {
      try {
        const stock = await inventoryService.getItem(ngo.ngoId, category);
        const availableQuantity = Number(stock?.availableQuantity || 0);
        if (availableQuantity < Number(quantity || 0)) return null;
        return {
          ngoId: ngo.ngoId,
          name: ngo.name || 'NGO',
          region: ngo.region || region || '',
          distanceKm: finiteNumber(ngo.distanceKm) ? ngo.distanceKm : null,
          availableQuantity,
        };
      } catch (err) {
        logger?.warn?.('Blanket Run backup stock lookup failed', { error: err.message, ngoId: ngo.ngoId });
        return null;
      }
    }));
    return stocked
      .filter(Boolean)
      .sort((a, b) => {
        const aDistance = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const bDistance = b.distanceKm ?? Number.POSITIVE_INFINITY;
        return aDistance - bDistance || b.availableQuantity - a.availableQuantity || a.name.localeCompare(b.name);
      })[0] || null;
  }

  async function getBoard(user, query = {}) {
    if (!user?.userId || !BOARD_ROLES.includes(user.role)) {
      throw httpError(403, 'FORBIDDEN', 'Blanket Run is available to verified NGOs, volunteers, and admins');
    }

    let verifiedNgoIds = new Set();
    if (user.role === 'NGO') {
      const actorNgoIds = Array.isArray(user.ngoIds) ? user.ngoIds : [];
      const fetched = await Promise.all(actorNgoIds.map((ngoId) => (
        serviceClient.getNgo(ngoId).catch(() => null)
      )));
      verifiedNgoIds = new Set(
        fetched.filter((ngo) => ngo && ngo.verificationStatus === 'VERIFIED').map((ngo) => ngo.ngoId),
      );
      if (verifiedNgoIds.size === 0) {
        throw httpError(403, 'NGO_NOT_VERIFIED', 'Your NGO must be verified to view the Blanket Run board');
      }
    }

    const profile = user.role === 'VOLUNTEER' && volunteers?.getById
      ? await volunteers.getById(normalizeVolunteerId(user.userId)).catch((err) => {
        logger?.warn?.('Blanket Run volunteer profile lookup failed', { error: err.message, userId: user.userId });
        return null;
      })
      : null;
    const canClaim = user.role === 'VOLUNTEER'
      && profile?.availability === 'AVAILABLE'
      && !profile?.reservedForRequestId;
    const claimBlockedReason = user.role !== 'VOLUNTEER'
      ? null
      : (!profile
        ? 'VOLUNTEER_PROFILE_REQUIRED'
        : (profile.availability !== 'AVAILABLE'
          ? 'VOLUNTEER_NOT_AVAILABLE'
          : (profile.reservedForRequestId ? 'VOLUNTEER_ALREADY_ASSIGNED' : null)));

    const region = String(query.region || '').trim();
    const category = String(query.category || '').trim();
    const matches = (itemRegion, itemCategory) => (
      (!region || itemRegion === region) && (!category || itemCategory === category)
    );
    const nowMs = Date.now();
    const generatedAt = new Date(nowMs).toISOString();
    const staleMinutes = threshold(config.liveBoardStaleMinutes, 15);
    const atRiskMinutes = threshold(config.unclaimedAssignmentMinutes, 30);
    const lowStockThreshold = threshold(config.lowInventoryThreshold, 5);

    const [inventorySummary, openRequests, pendingRequests, assignmentGroups] = await Promise.all([
      inventoryService.regionalSummary(region || undefined, category || undefined),
      requests.queryByStatus('OPEN_FOR_CLAIM'),
      requests.queryByStatus('PENDING_APPROVAL'),
      Promise.all(ACTIVE_ASSIGNMENT_STATES.map((status) => assignments.queryByStatus(status))),
    ]);

    const inventoryItems = (inventorySummary?.items || [])
      .filter((item) => matches(item.region, item.category));
    const stockGroups = new Map();
    for (const item of inventoryItems) {
      const itemRegion = item.region || 'Unknown';
      const key = `${itemRegion}\u0000${item.category}`;
      const group = stockGroups.get(key) || {
        region: itemRegion,
        category: item.category,
        available: 0,
        reserved: 0,
        ngoIds: new Set(),
        lastUpdatedAt: null,
      };
      group.available += Number(item.availableQuantity || 0);
      group.reserved += Number(item.reservedQuantity || 0);
      if (item.ngoId) group.ngoIds.add(item.ngoId);
      group.lastUpdatedAt = laterTimestamp(group.lastUpdatedAt, item.updatedAt);
      stockGroups.set(key, group);
    }
    const stock = [...stockGroups.values()]
      .map((group) => ({
        region: group.region,
        category: group.category,
        available: group.available,
        reserved: group.reserved,
        ngoCount: group.ngoIds.size,
        lowStock: group.available <= lowStockThreshold,
        lastUpdatedAt: group.lastUpdatedAt,
        ageMinutes: minutesSince(group.lastUpdatedAt, nowMs),
        stale: isOlderThan(group.lastUpdatedAt, nowMs, staleMinutes),
      }))
      .sort((a, b) => a.region.localeCompare(b.region) || a.category.localeCompare(b.category));

    const allActiveAssignments = assignmentGroups.flat();
    const activeAssignees = new Set(
      allActiveAssignments
        .map((assignment) => normalizeVolunteerId(assignment.volunteerId))
        .filter(Boolean),
    );
    const activeRows = (await Promise.all(allActiveAssignments.map(async (assignment) => {
      const request = await requests.getById(assignment.requestId).catch((err) => {
        logger?.warn?.('Blanket Run assignment request lookup failed', {
          error: err.message,
          requestId: assignment.requestId,
        });
        return null;
      });
      if (!request) return null;
      if (!ACTIVE_ASSIGNMENT_STATES.includes(assignment.status)) return null;
      const itemRegion = request.region || assignment.dropoff?.name || '';
      const itemCategory = assignment.category || request.assistanceType || '';
      if (!matches(itemRegion, itemCategory)) return null;
      return { assignment, request };
    }))).filter(Boolean);

    const openNeedsSource = (openRequests || []).filter((request) => (
      request.status === 'OPEN_FOR_CLAIM'
      && !request.assignmentId
      && matches(request.region, request.assistanceType)
    ));
    const pendingSource = (pendingRequests || []).filter((request) => (
      matches(request.region, request.assistanceType)
    ));
    const ngoMap = await loadNgoMap([
      ...openNeedsSource.map((request) => request.ngoId),
      ...activeRows.map(({ assignment }) => assignment.ngoId),
    ]);

    const openNeeds = openNeedsSource.map((request) => {
      const ngo = ngoMap.get(request.ngoId);
      const lastUpdatedAt = request.updatedAt || request.openedAt || null;
      return {
        requestId: request.requestId,
        region: request.region,
        assistanceType: request.assistanceType,
        quantity: request.quantity,
        urgency: request.urgency,
        priorityScore: request.priorityScore ?? null,
        status: 'OPEN_FOR_CLAIM',
        ngo: ngoSummary(request.ngoId, ngo, request.region),
        pickupArea: ngo?.region || request.region || '',
        openedAt: request.openedAt || null,
        lastUpdatedAt,
        ageMinutes: minutesSince(lastUpdatedAt, nowMs),
        stale: isOlderThan(lastUpdatedAt, nowMs, staleMinutes),
        canWithdraw: user.role === 'ADMIN' || (user.role === 'NGO' && verifiedNgoIds.has(request.ngoId)),
        canClaim,
      };
    }).sort((a, b) => (
      (b.priorityScore ?? -1) - (a.priorityScore ?? -1)
      || String(a.openedAt || '').localeCompare(String(b.openedAt || ''))
    ));

    const demandGroups = new Map();
    for (const request of pendingSource) {
      const key = `${request.region || 'Unknown'}\u0000${request.assistanceType}`;
      const group = demandGroups.get(key) || {
        region: request.region || 'Unknown',
        category: request.assistanceType,
        pendingCount: 0,
        requestedQuantity: 0,
        newestUpdatedAt: null,
        oldestUpdatedAt: null,
      };
      group.pendingCount += 1;
      group.requestedQuantity += Number(request.quantity || 0);
      group.newestUpdatedAt = laterTimestamp(group.newestUpdatedAt, request.updatedAt || request.createdAt);
      group.oldestUpdatedAt = earlierTimestamp(group.oldestUpdatedAt, request.createdAt || request.updatedAt);
      demandGroups.set(key, group);
    }
    const pendingDemand = [...demandGroups.values()]
      .map((group) => ({
        region: group.region,
        category: group.category,
        pendingCount: group.pendingCount,
        requestedQuantity: group.requestedQuantity,
        lastUpdatedAt: group.newestUpdatedAt,
        oldestRequestAt: group.oldestUpdatedAt,
        ageMinutes: minutesSince(group.newestUpdatedAt, nowMs),
        stale: isOlderThan(group.newestUpdatedAt, nowMs, staleMinutes),
      }))
      .sort((a, b) => b.pendingCount - a.pendingCount || a.region.localeCompare(b.region));

    const claimedPickups = await Promise.all(activeRows.map(async ({ assignment, request }) => {
      const lastProgressMs = assignmentLastProgressAt(assignment);
      const lastProgressAt = lastProgressMs === null ? null : new Date(lastProgressMs).toISOString();
      const stalledMinutes = lastProgressMs === null
        ? null
        : Math.max(0, Math.floor((nowMs - lastProgressMs) / 60000));
      const atRisk = lastProgressMs === null || (nowMs - lastProgressMs) >= atRiskMinutes * 60000;
      const ngo = ngoMap.get(assignment.ngoId);
      const mine = user.role === 'VOLUNTEER'
        && normalizeVolunteerId(user.userId) === normalizeVolunteerId(assignment.volunteerId);
      const ownerNgo = user.role === 'NGO' && verifiedNgoIds.has(assignment.ngoId);
      const revealVolunteer = user.role === 'ADMIN' || ownerNgo || mine;

      let backup = null;
      if (atRisk) {
        const dropoff = assignment.dropoff || {};
        const origin = finiteNumber(request.latitude) && finiteNumber(request.longitude)
          ? { latitude: request.latitude, longitude: request.longitude }
          : (finiteNumber(dropoff.latitude) && finiteNumber(dropoff.longitude)
            ? { latitude: dropoff.latitude, longitude: dropoff.longitude }
            : null);
        const suggestionRegion = request.region || dropoff.name || '';
        const [suggestedVolunteer, suggestedNgo] = await Promise.all([
          findSuggestedVolunteer({ region: suggestionRegion, origin, activeAssignees }),
          findSuggestedNgo({
            origin,
            category: assignment.category || request.assistanceType,
            quantity: assignment.quantity ?? request.quantity,
            currentNgoId: assignment.ngoId,
            region: suggestionRegion,
          }),
        ]);
        backup = { suggestedVolunteer, suggestedNgo };
      }

      return {
        assignmentId: assignment.assignmentId,
        requestId: assignment.requestId,
        status: assignment.status,
        region: request.region || assignment.dropoff?.name || '',
        assistanceType: assignment.category || request.assistanceType,
        quantity: assignment.quantity ?? request.quantity,
        urgency: request.urgency || null,
        ngo: ngoSummary(assignment.ngoId, ngo, request.region || ''),
        pickupArea: assignment.pickup?.name || ngo?.region || '',
        dropoffArea: assignment.dropoff?.name || request.region || '',
        claimedAt: assignment.createdAt || null,
        lastProgressAt,
        ageMinutes: stalledMinutes,
        stalledMinutes,
        stale: isOlderThan(lastProgressAt, nowMs, staleMinutes),
        atRisk,
        riskThresholdMinutes: atRiskMinutes,
        mine,
        volunteer: revealVolunteer
          ? { name: assignment.volunteerName || 'Volunteer', isYou: mine }
          : null,
        backup,
      };
    }));
    claimedPickups.sort((a, b) => (
      Number(b.atRisk) - Number(a.atRisk)
      || (b.stalledMinutes ?? Number.MAX_SAFE_INTEGER) - (a.stalledMinutes ?? Number.MAX_SAFE_INTEGER)
      || a.assignmentId.localeCompare(b.assignmentId)
    ));

    const staleCount = stock.filter((item) => item.stale).length
      + openNeeds.filter((item) => item.stale).length
      + pendingDemand.filter((item) => item.stale).length
      + claimedPickups.filter((item) => item.stale).length;
    const atRiskPickups = claimedPickups.filter((item) => item.atRisk).length;

    return {
      generatedAt,
      filters: { region: region || 'all', category: category || 'all' },
      thresholds: {
        boardStaleMinutes: staleMinutes,
        assignmentAtRiskMinutes: atRiskMinutes,
      },
      viewer: {
        role: user.role,
        canClaim,
        claimBlockedReason,
      },
      summary: {
        stockAvailable: stock.reduce((sum, item) => sum + item.available, 0),
        stockReserved: stock.reduce((sum, item) => sum + item.reserved, 0),
        stockGroups: stock.length,
        openNeeds: openNeeds.length,
        openQuantity: openNeeds.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
        pendingNeeds: pendingDemand.reduce((sum, item) => sum + item.pendingCount, 0),
        pendingQuantity: pendingDemand.reduce((sum, item) => sum + item.requestedQuantity, 0),
        activePickups: claimedPickups.length,
        atRiskPickups,
        staleCount,
      },
      stock,
      openNeeds,
      pendingDemand,
      claimedPickups,
    };
  }

  async function openForClaim({ requestId, ngoId, actor }) {
    if (!actor?.userId || !['ADMIN', 'NGO'].includes(actor.role)) {
      throw httpError(403, 'FORBIDDEN', 'Only admins or verified NGOs can open a bundle for claim');
    }
    const request = await requests.getById(requestId);
    if (!request) throw httpError(404, 'REQUEST_NOT_FOUND', 'Request not found');
    if (request.status !== 'PENDING_APPROVAL' || request.assignmentId) {
      throw httpError(409, 'INVALID_STATE', `Cannot open request in state ${request.status}`);
    }

    if (actor.role === 'NGO') {
      const actorNgoIds = Array.isArray(actor.ngoIds) ? actor.ngoIds : [];
      if (!actorNgoIds.includes(ngoId)) {
        throw httpError(403, 'FORBIDDEN', 'NGO is not authorized for this scope');
      }
      let actorNgo;
      try {
        actorNgo = await serviceClient.getNgo(ngoId);
      } catch {
        throw httpError(404, 'NGO_NOT_FOUND', 'NGO not found');
      }
      if (actorNgo?.verificationStatus !== 'VERIFIED') {
        throw httpError(403, 'NGO_NOT_VERIFIED', 'NGO must be verified to open a bundle for claim');
      }
      const recommendationRows = recommendations?.getByRequest
        ? await recommendations.getByRequest(requestId).catch(() => [])
        : [];
      const ranked = new Set([
        ...(request.aiRecommendation?.rankedNgoIds || []),
        ...recommendationRows.map((row) => row.ngoId),
      ].filter(Boolean));
      if (!ranked.has(ngoId)) {
        throw httpError(403, 'FORBIDDEN', 'NGO is not an authorized recommended recipient for this request');
      }
    }

    const validation = await matching.validate(request, {
      ngoId,
      requireVolunteer: false,
      allowedStatuses: ['PENDING_APPROVAL'],
    });
    if (!validation.valid) {
      const err = httpError(422, 'VALIDATION_FAILED', 'Backend validation failed');
      err.details = validation.checks;
      throw err;
    }

    const meta = { actorId: actor.userId, requestId, region: request.region };
    const reserve = await inventoryService.reserve(
      ngoId,
      request.assistanceType,
      request.quantity,
      meta,
    );
    if (!reserve.ok) {
      throw httpError(409, 'INSUFFICIENT_STOCK', 'Insufficient inventory to open this request for claim');
    }

    const openedAt = new Date().toISOString();
    const openToken = `opn_${randomUUID()}`;
    const transition = await requests.transition(requestId, {
      from: ['PENDING_APPROVAL'],
      to: 'OPEN_FOR_CLAIM',
      set: {
        ngoId,
        openedBy: actor.userId,
        openedAt,
        openToken,
        priorityScore: request.priorityScore ?? 0,
      },
      absent: ['assignmentId'],
    });
    if (!transition.ok) {
      await inventoryService.release(ngoId, request.assistanceType, request.quantity, meta)
        .catch((err) => logger?.warn?.('Open-for-claim release failed', { error: err.message, requestId }));
      throw httpError(409, 'INVALID_STATE', 'Request changed state before it could be opened for claim');
    }

    await notify({
      event: 'REQUEST_OPENED_FOR_CLAIM',
      recipientId: request.citizenId,
      recipientRole: 'CITIZEN',
      requestId,
      message: 'Your relief request is approved and open for a volunteer to claim',
    });
    await audit(actor, 'REQUEST_OPENED_FOR_CLAIM', {
      entityId: requestId,
      ngoId,
      quantity: request.quantity,
      assistanceType: request.assistanceType,
    });
    logger?.info?.('Request opened for claim', { requestId, ngoId, actorId: actor.userId });
    return { requestId, status: 'OPEN_FOR_CLAIM', ngoId, openedAt };
  }

  async function claim(requestId, actor) {
    if (!actor?.userId || actor.role !== 'VOLUNTEER') {
      throw httpError(403, 'FORBIDDEN', 'Only volunteers can claim a bundle');
    }
    const request = await requests.getById(requestId);
    if (!request) throw httpError(404, 'REQUEST_NOT_FOUND', 'Request not found');
    if (['ASSIGNED', 'IN_TRANSIT'].includes(request.status) && request.assignmentId) {
      throw httpError(409, 'ALREADY_CLAIMED', 'This bundle has already been claimed');
    }
    if (request.status !== 'OPEN_FOR_CLAIM' || request.assignmentId || !request.openToken || !request.ngoId) {
      throw httpError(409, 'INVALID_STATE', `Cannot claim request in state ${request.status}`);
    }

    const volunteerId = normalizeVolunteerId(actor.userId);
    const profile = volunteers?.getById
      ? await volunteers.getById(volunteerId).catch(() => null)
      : null;
    if (!profile) {
      throw httpError(409, 'VOLUNTEER_PROFILE_REQUIRED', 'Complete your volunteer profile before claiming a bundle');
    }
    if (profile.availability !== 'AVAILABLE') {
      throw httpError(409, 'VOLUNTEER_NOT_AVAILABLE', 'Set your availability to AVAILABLE before claiming a bundle');
    }
    if (profile.reservedForRequestId) {
      throw httpError(409, 'VOLUNTEER_ALREADY_ASSIGNED', 'You already have an active assignment');
    }

    let ngo = null;
    try {
      ngo = await serviceClient.getNgo(request.ngoId);
    } catch (err) {
      logger?.warn?.('Claim pickup lookup failed', { error: err.message, requestId, ngoId: request.ngoId });
    }
    const pickup = ngo
      ? { name: ngo.name, latitude: ngo.latitude, longitude: ngo.longitude }
      : null;

    const reservationId = `rsv_${randomUUID()}`;
    let volunteerReserved = false;
    if (volunteers?.reserveForRequest) {
      const reservation = await volunteers.reserveForRequest(volunteerId, requestId, reservationId);
      if (!reservation.ok) {
        throw httpError(409, 'VOLUNTEER_ALREADY_ASSIGNED', 'You already have an active assignment');
      }
      volunteerReserved = true;
    }

    let assignment;
    try {
      assignment = await assignmentService.claim(request, {
        volunteerId,
        volunteerName: profile.name || actor.email || 'Volunteer',
        pickup,
        actorId: actor.userId,
        ...(volunteerReserved ? { volunteerReservationId: reservationId } : {}),
      });
    } catch (err) {
      if (volunteerReserved) {
        await volunteers.releaseReservation(volunteerId, reservationId)
          .catch((releaseErr) => logger?.warn?.('Claim volunteer reservation release failed', {
            error: releaseErr.message,
            requestId,
            volunteerId,
          }));
      }
      throw err;
    }

    await audit(actor, 'REQUEST_CLAIMED', {
      entityId: requestId,
      assignmentId: assignment.assignmentId,
      ngoId: request.ngoId,
      volunteerId,
      quantity: request.quantity,
    });
    logger?.info?.('Bundle claimed', { requestId, assignmentId: assignment.assignmentId, volunteerId });
    return { assignment };
  }

  async function withdraw(requestId, actor) {
    if (!actor?.userId || !['ADMIN', 'NGO'].includes(actor.role)) {
      throw httpError(403, 'FORBIDDEN', 'Only admins or verified NGOs can withdraw an open bundle');
    }
    const request = await requests.getById(requestId);
    if (!request) throw httpError(404, 'REQUEST_NOT_FOUND', 'Request not found');
    if (request.status !== 'OPEN_FOR_CLAIM' || request.assignmentId) {
      throw httpError(409, 'INVALID_STATE', `Cannot withdraw request in state ${request.status}`);
    }
    if (!request.openToken || !request.ngoId) {
      throw httpError(409, 'INVALID_STATE', 'Request has no reserved open bundle');
    }
    if (actor.role === 'NGO') {
      const actorNgoIds = Array.isArray(actor.ngoIds) ? actor.ngoIds : [];
      if (!actorNgoIds.includes(request.ngoId)) {
        throw httpError(403, 'FORBIDDEN', 'NGO is not authorized for this open bundle');
      }
      let ngo = null;
      try {
        ngo = await serviceClient.getNgo(request.ngoId);
      } catch {
        ngo = null;
      }
      if (ngo?.verificationStatus !== 'VERIFIED') {
        throw httpError(403, 'NGO_NOT_VERIFIED', 'NGO must be verified to withdraw an open bundle');
      }
    }

    const withdrawToken = `wdr_${randomUUID()}`;
    const transition = await requests.transition(requestId, {
      from: ['OPEN_FOR_CLAIM'],
      to: 'PENDING_APPROVAL',
      set: {
        openToken: withdrawToken,
        priorityScore: request.priorityScore ?? 0,
      },
      remove: ['ngoId', 'openedBy', 'openedAt', 'volunteerId', 'claimedBy', 'claimedAt'],
      absent: ['assignmentId'],
      match: { openToken: request.openToken },
    });
    if (!transition.ok) {
      throw httpError(409, 'INVALID_STATE', 'Request changed state before it could be withdrawn');
    }

    let released = false;
    try {
      const result = await inventoryService.release(
        request.ngoId,
        request.assistanceType,
        request.quantity,
        { actorId: actor.userId, requestId, region: request.region },
      );
      released = Boolean(result?.ok);
    } catch (err) {
      logger?.warn?.('Open bundle stock release failed', { error: err.message, requestId });
    }
    if (!released) {
      const restored = await requests.transition(requestId, {
        from: ['PENDING_APPROVAL'],
        to: 'OPEN_FOR_CLAIM',
        set: {
          ngoId: request.ngoId,
          openedBy: request.openedBy,
          openedAt: request.openedAt,
          openToken: request.openToken,
          priorityScore: request.priorityScore ?? 0,
        },
        absent: ['assignmentId'],
        match: { openToken: withdrawToken },
      }).catch((err) => {
        logger?.error?.('Open bundle rollback failed', { error: err.message, requestId });
        return { ok: false };
      });
      throw httpError(
        500,
        'STOCK_RELEASE_FAILED',
        restored.ok ? 'Could not release reserved stock; bundle remains open' : 'Could not release reserved stock',
      );
    }

    await audit(actor, 'REQUEST_OPEN_CLAIM_WITHDRAWN', {
      entityId: requestId,
      ngoId: request.ngoId,
      quantity: request.quantity,
      assistanceType: request.assistanceType,
    });
    logger?.info?.('Open claim withdrawn', { requestId, ngoId: request.ngoId, actorId: actor.userId });
    return { requestId, status: 'PENDING_APPROVAL' };
  }

  return { getBoard, openForClaim, claim, withdraw };
}
