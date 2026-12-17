import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { loadConfig } from './config/env.js';
import { correlationMiddleware } from './middleware/correlationId.js';
import { stripIdentityHeaders } from './middleware/auth.middleware.js';
import { createRateLimiter } from './middleware/rateLimiter.middleware.js';
import { createGatewayRoutes } from './routes/gateway.routes.js';
import { configureXRay, finalizeXRay } from './middleware/xray.js';

export function createApp(customConfig = null) {
  const config = loadConfig(customConfig || {});
  const app = express();
  const rateLimiter = createRateLimiter(config);
  const { xray } = configureXRay(app, 'warmthos-gateway');

  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(correlationMiddleware);
  app.use(stripIdentityHeaders);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'gateway', timestamp: new Date().toISOString() });
  });

  app.use('/api', rateLimiter, createGatewayRoutes(config));

  app.use((req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.originalUrl}` },
    });
  });

  finalizeXRay(app, xray);

  return { app, config, rateLimiter };
}

const isMain = path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url);
if (isMain) {
  const { app, config } = createApp();
  app.listen(config.port, () => {
    console.log(JSON.stringify({ level: 'info', service: 'gateway', message: `Listening on ${config.port}` }));
  });
}
