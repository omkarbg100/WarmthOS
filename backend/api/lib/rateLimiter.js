export function createRateLimiter(config) {
  const store = new Map();
  const windowMs = config.rateLimitWindowMs ?? 60000;
  const maxRequests = config.rateLimitMax ?? 120;

  return (req, res, next) => {
    const now = Date.now();
    if (store.size > 1000) {
      for (const [key, entry] of store) {
        if (now >= entry.resetAt) store.delete(key);
      }
    }

    const key = req.user?.userId || req.ip || 'anonymous';
    const entry = store.get(key);
    if (!entry || now >= entry.resetAt) {
      store.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    entry.count += 1;
    if (entry.count > maxRequests) {
      return res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many requests', correlationId: req.correlationId },
      });
    }
    return next();
  };
}
