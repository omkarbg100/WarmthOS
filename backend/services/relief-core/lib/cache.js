import { createClient } from 'redis';

export function createCache(config, logger) {
  let client = null;
  if (config.redisUrl && config.nodeEnv !== 'test') {
    client = createClient({ url: config.redisUrl });
    client.on('error', () => {});
    client.connect().catch(() => {});
  }

  const key = (suffix) => `${config.redisPrefix}${suffix}`;

  return {
    async get(key, fallback) {
      if (!client?.isReady) return fallback;
      try {
        const raw = await client.get(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    },
    async set(key, value, ttlSec = config.cacheTtlSec) {
      if (!client?.isReady) return;
      try {
        await client.set(key, JSON.stringify(value), { EX: ttlSec });
      } catch {
        /* cache best-effort */
      }
    },
    async del(key) {
      if (!client?.isReady) return;
      try {
        await client.del(key);
      } catch {
        /* noop */
      }
    },
    key,
    async close() {
      if (client?.isOpen) await client.quit();
    },
  };
}
