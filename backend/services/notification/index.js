import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { loadConfig } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { createDocumentClient, createSnsClient, createSqsClient } from './lib/aws.js';
import { correlation, errorHandler } from './lib/http.js';
import { createNotificationRepository } from './repositories/notificationRepository.js';
import { createIdempotencyRepository } from './repositories/idempotencyRepository.js';
import { createNotificationService } from './services/notificationService.js';
import { createNotificationRoutes } from './routes/notification.routes.js';

export function createApp(overrides = {}) {
  const config = loadConfig(overrides.config || {});
  const logger = overrides.logger || createLogger(config.serviceName);
  const ddb = overrides.ddb || createDocumentClient(config);
  const sqs = overrides.sqs || createSqsClient(config);
  const sns = overrides.sns || createSnsClient(config);
  const notificationRepo = overrides.notificationRepo || createNotificationRepository({ config, ddb });
  const idempotencyRepo = overrides.idempotencyRepo || createIdempotencyRepository({ config, ddb });
  const service = overrides.service || createNotificationService({ config, ddb, sqs, sns, notificationRepo, idempotencyRepo, logger });

  const app = express();
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(correlation);
  app.get('/health', (_req,res)=> res.json({ status:'ok', service: config.serviceName, appEnv: config.appEnv, timestamp: new Date().toISOString() }));
  app.use(createNotificationRoutes({ service, config }));
  app.use((req,res)=> res.status(404).json({ error: { code:'NOT_FOUND', message:`Route not found: ${req.method} ${req.originalUrl}` } }));
  app.use(errorHandler(logger));
  return { app, config, logger, service };
}

const isMain = path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url);
if (isMain) { const { app, config, logger, service } = createApp(); app.listen(config.port, () => { logger.info(`Notification service listening on ${config.port}`, { appEnv: config.appEnv }); service.start(); }); }
