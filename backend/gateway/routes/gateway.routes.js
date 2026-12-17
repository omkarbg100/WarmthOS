import express from 'express';
import { createRequireAuth } from '../middleware/auth.middleware.js';
import { proxyWithHeader } from '../utils/proxyWithHeader.js';

async function checkServiceHealth(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const resp = await fetch(`${url.replace(/\/$/, '')}/health`, { signal: controller.signal });
    return { status: resp.ok ? 'UP' : 'DEGRADED', statusCode: resp.status };
  } catch (err) {
    return { status: 'DOWN', error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

export function createGatewayRoutes(config) {
  const router = express.Router();
  const requireAuth = createRequireAuth(config);

  router.get('/health/services', async (_req, res) => {
    const entries = await Promise.all(
      Object.entries(config.services).map(async ([name, url]) => [name, await checkServiceHealth(url)]),
    );
    res.json({
      gateway: 'UP',
      timestamp: new Date().toISOString(),
      services: Object.fromEntries(entries),
    });
  });

  // Public auth endpoints
  router.post('/auth/register', proxyWithHeader(config.services.auth, config));
  router.post('/auth/login', proxyWithHeader(config.services.auth, config));

  // Protected microservice routes
  router.use('/auth', requireAuth, proxyWithHeader(config.services.auth, config));
  router.use('/relief', requireAuth, proxyWithHeader(config.services.relief, config));
  router.use('/ai', requireAuth, proxyWithHeader(config.services.ai, config));
  router.use('/admin', requireAuth, proxyWithHeader(config.services.admin, config));
  router.use('/notifications', requireAuth, proxyWithHeader(config.services.notifications, config));

  return router;
}
