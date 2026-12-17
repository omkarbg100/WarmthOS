import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { loadConfig } from './config/env.js';
import { createLogger } from './lib/logger.js';
import {
  createDocumentClient,
  createS3Client,
  createSqsClient,
  createLocationClient,
} from './lib/aws.js';
import { correlation, errorHandler } from './lib/http.js';
import { createCache } from './lib/cache.js';
import { createServiceClient } from './lib/serviceClient.js';
import { createEventPublisher } from './lib/events.js';
import { createRequestRepository } from './repositories/requestRepository.js';
import { createInventoryRepository } from './repositories/inventoryRepository.js';
import { createRecommendationRepository } from './repositories/recommendationRepository.js';
import { createAssignmentRepository } from './repositories/assignmentRepository.js';
import { createRequestService } from './services/requestService.js';
import { createInventoryService } from './services/inventoryService.js';
import { createMatchingValidationService } from './services/matchingValidationService.js';
import { createAssignmentService } from './services/assignmentService.js';
import { createRecommendationService } from './services/recommendationService.js';
import { createApprovalService } from './services/approvalService.js';
import { createReliefRoutes } from './routes/relief.routes.js';

export function createApp(overrides = {}) {
  const config = loadConfig(overrides.config || {});
  const logger = overrides.logger || createLogger(config.serviceName);

  let services = overrides.services;
  let cache = overrides.cache;

  if (!services) {
    const ddb = overrides.ddb || createDocumentClient(config);
    const s3 = overrides.s3 || createS3Client(config);
    const publicS3 = overrides.publicS3 || createS3Client(config, { publicEndpoint: true });
    const sqs = overrides.sqs || createSqsClient(config);
    const locationClient = overrides.locationClient || createLocationClient(config);
    cache = cache || createCache(config, logger);
    const serviceClient = overrides.serviceClient || createServiceClient({ config, logger });
    const events = overrides.events || createEventPublisher({ config, sqs, logger });

    const repositories = {
      requests: createRequestRepository({ config, ddb }),
      inventory: createInventoryRepository({ config, ddb }),
      recommendations: createRecommendationRepository({ config, ddb }),
      assignments: createAssignmentRepository({ config, ddb }),
    };

    const inventoryService = createInventoryService({ config, repositories, cache, serviceClient, logger, events });
    const assignmentService = createAssignmentService({ config, repositories, publicS3, events, logger, inventoryService });
    const matching = createMatchingValidationService({ config, repositories, serviceClient, logger, locationClient });

    services = {
      repositories,
      events,
      inventoryService,
      assignmentService,
      matching,
      requestService: createRequestService({ config, repositories, publicS3, events, locationClient, logger }),
      recommendationService: createRecommendationService({ repositories, events, logger, serviceClient }),
      approvalService: createApprovalService({
        repositories,
        matching,
        inventoryService,
        assignmentService,
        events,
        logger,
      }),
    };
  }

  const app = express();
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '5mb' }));
  app.use(correlation);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: config.serviceName, appEnv: config.appEnv, timestamp: new Date().toISOString() });
  });

  app.use(createReliefRoutes({ config, services }));

  app.use((req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.originalUrl}` },
    });
  });

  app.use(errorHandler(logger));

  return { app, config, logger, services };
}

const isMain = path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url);
if (isMain) {
  const { app, config, logger } = createApp();
  app.listen(config.port, () => logger.info(`Relief core service listening on ${config.port}`, { appEnv: config.appEnv }));
}
