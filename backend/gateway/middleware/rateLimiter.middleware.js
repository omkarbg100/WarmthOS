import { createClient } from 'redis';

export function createRateLimiter(config) {
  const memoryStore = new Map();
  let redisClient = null;

  if (config.redisUrl && config.nodeEnv !== 'test') {
    redisClient = createClient({ url: config.redisUrl });
    redisClient.on('error', () => {});
    redisClient.connect().catch(() => {});
  }

  const middleware = async (req, res, next) => {
    const key = `rl:${req.user?.userId || req.ip || 'anon'}`;
    const windowMs = config.rateLimitWindowMs;

    try {
      let count;
      if (redisClient?.isReady) {
        count = await redisClient.incr(key);
        if (count === 1) await redisClient.pExpire(key, windowMs);
      } else {
        const now = Date.now();
        const entry = memoryStore.get(key);
        if (!entry || now > entry.resetAt) {
          memoryStore.set(key, { count: 1, resetAt: now + windowMs });
          count = 1;
        } else {
          entry.count += 1;
          count = entry.count;
        }
      }

      if (count > config.rateLimitMax) {
        return res.status(429).json({
          error: { code: 'RATE_LIMITED', message: 'Too many requests', correlationId: req.correlationId },
        });
      }
      return next();
    } catch {
      return next();
    }
  };

  middleware.close = async () => {
    if (redisClient?.isOpen) await redisClient.quit();
  };

  return middleware;
}
