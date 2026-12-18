export function createCache(config) {
  const store = new Map();

  return {
    key(suffix) {
      return `${config.cacheKeyPrefix || 'warmthos:'}${suffix}`;
    },
    async get(key, fallback) {
      const entry = store.get(key);
      if (!entry) return fallback;
      if (entry.expiresAt && Date.now() > entry.expiresAt) {
        store.delete(key);
        return fallback;
      }
      return entry.value;
    },
    async set(key, value, ttlSec = config.cacheTtlSec) {
      store.set(key, {
        value,
        expiresAt: ttlSec > 0 ? Date.now() + ttlSec * 1000 : null,
      });
    },
    async del(key) {
      store.delete(key);
    },
    async close() {
      store.clear();
    },
  };
}
