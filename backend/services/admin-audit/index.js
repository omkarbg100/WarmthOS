import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { loadConfig } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { createDocumentClient, createS3Client, createSqsClient, createSfnClient } from './lib/aws.js';
import { correlation, errorHandler } from './lib/http.js';
import { createAuditRepository } from './repositories/auditRepository.js';
import { createAdminService } from './services/adminService.js';
import { createAdminRoutes } from './routes/admin.routes.js';

export function createApp(overrides = {}) {
  const config = loadConfig(overrides.config || {});
  const logger = overrides.logger || createLogger(config.serviceName);
  const ddb = overrides.ddb || createDocumentClient(config);
  const s3 = overrides.s3 || createS3Client(config);
  const publicS3 = overrides.publicS3 || createS3Client(config, { publicEndpoint: true });
  const sqs = overrides.sqs || createSqsClient(config);
  const sfn = overrides.sfn || createSfnClient(config);
  const auditRepo = overrides.auditRepo || createAuditRepository({ config, ddb });
  const service = overrides.service || createAdminService({ config, auditRepo, s3, publicS3, sqs, sfn, logger });

  const app = express();
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '2mb' }));
  app.use(correlation);
  app.get('/health', (_req,res)=> res.json({ status:'ok', service: config.serviceName, appEnv: config.appEnv, timestamp: new Date().toISOString() }));
  app.use(createAdminRoutes({ service, config }));
  app.use((req,res)=> res.status(404).json({ error: { code:'NOT_FOUND', message:`Route not found: ${req.method} ${req.originalUrl}` } }));
  app.use(errorHandler(logger));
  return { app, config, logger };
}

const isMain = path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url);
if (isMain) { const { app, config, logger } = createApp(); app.listen(config.port, () => logger.info(`Admin/Audit listening on ${config.port}`, { appEnv: config.appEnv })); }
