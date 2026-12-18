import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { loadConfig } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { createDocumentClient, createS3Client, createLocationClient } from './lib/aws.js';
import { correlation, errorHandler } from './lib/http.js';
import { stripIdentityHeaders, createAuthMiddleware } from './lib/auth.js';
import { createRateLimiter } from './lib/rateLimiter.js';
import { createCache } from './lib/cache.js';
import { createEventPublisher } from './lib/events.js';
import { createServiceClient } from './lib/serviceClient.js';
import { createUserRepository } from './modules/auth/repositories/userRepository.js';
import { createNgoRepository } from './modules/auth/repositories/ngoRepository.js';
import { createVolunteerRepository } from './modules/auth/repositories/volunteerRepository.js';
import { createAuthService } from './modules/auth/services/authService.js';
import { createAuthRoutes } from './modules/auth/routes/auth.routes.js';
import { createRequestRepository } from './modules/relief/repositories/requestRepository.js';
import { createInventoryRepository } from './modules/relief/repositories/inventoryRepository.js';
import { createRecommendationRepository } from './modules/relief/repositories/recommendationRepository.js';
import { createAssignmentRepository } from './modules/relief/repositories/assignmentRepository.js';
import { createRequestService } from './modules/relief/services/requestService.js';
import { createInventoryService } from './modules/relief/services/inventoryService.js';
import { createMatchingValidationService } from './modules/relief/services/matchingValidationService.js';
import { createAssignmentService } from './modules/relief/services/assignmentService.js';
import { createRecommendationService } from './modules/relief/services/recommendationService.js';
import { createApprovalService } from './modules/relief/services/approvalService.js';
import { createAutoDispatchService } from './modules/relief/services/autoDispatchService.js';
import { createBlanketRunService } from './modules/relief/services/blanketRunService.js';
import { createReliefRoutes } from './modules/relief/routes/relief.routes.js';
import { createAuditRepository } from './modules/admin/repositories/auditRepository.js';
import { createAdminService } from './modules/admin/services/adminService.js';
import { createAdminRoutes } from './modules/admin/routes/admin.routes.js';
import { createNotificationRepository } from './modules/notifications/repositories/notificationRepository.js';
import { createIdempotencyRepository } from './modules/notifications/repositories/idempotencyRepository.js';
import { createNotificationService } from './modules/notifications/services/notificationService.js';
import { createNotificationRoutes } from './modules/notifications/routes/notification.routes.js';

export function createApp(overrides = {}) {
  const config = loadConfig(overrides.config || {});
  const logger = overrides.logger || createLogger(config.serviceName);
  const ddb = overrides.ddb || createDocumentClient(config);
  const s3 = overrides.s3 || createS3Client(config);
  const publicS3 = overrides.publicS3 || createS3Client(config, { publicEndpoint: true });
  const locationClient = overrides.locationClient ?? createLocationClient(config);

  const authRepositories = {
    users: createUserRepository({ config, ddb }),
    ngos: createNgoRepository({ config, ddb }),
    volunteers: createVolunteerRepository({ config, ddb }),
  };
  const authService = overrides.authService || createAuthService({
    config,
    repositories: authRepositories,
    s3,
    publicS3,
    logger,
  });

  const notificationRepo = createNotificationRepository({ config, ddb });
  const idempotencyRepo = createIdempotencyRepository({ config, ddb });
  const notificationService = overrides.notificationService || createNotificationService({
    config,
    notificationRepo,
    idempotencyRepo,
    logger,
  });

  const cache = overrides.cache || createCache(config);
  const serviceClient = overrides.serviceClient || createServiceClient({ authService });
  const auditRepo = createAuditRepository({ config, ddb });

  let reliefServices = overrides.reliefServices;
  let events = overrides.events;
  if (!reliefServices) {
    events = events || createEventPublisher({
      config,
      logger,
      notificationService,
      getRecommendationService: () => reliefServices?.recommendationService,
    });

    const repositories = {
      requests: createRequestRepository({ config, ddb }),
      inventory: createInventoryRepository({ config, ddb }),
      recommendations: createRecommendationRepository({ config, ddb }),
      assignments: createAssignmentRepository({ config, ddb }),
    };

    const inventoryService = createInventoryService({
      config,
      repositories,
      cache,
      serviceClient,
      logger,
      events,
    });
    const assignmentService = createAssignmentService({
      config,
      repositories,
      publicS3,
      events,
      logger,
      inventoryService,
      volunteers: authRepositories.volunteers,
    });
    const matching = createMatchingValidationService({
      config,
      repositories,
      serviceClient,
      logger,
      locationClient,
    });

    const blanketRunService = createBlanketRunService({
      config,
      repositories,
      volunteers: authRepositories.volunteers,
      serviceClient,
      matching,
      inventoryService,
      assignmentService,
      events,
      auditRepo,
      logger,
    });

    reliefServices = {
      repositories,
      events,
      inventoryService,
      assignmentService,
      matching,
      blanketRunService,
      autoDispatchService: null,
      requestService: createRequestService({
        config,
        repositories,
        publicS3,
        events,
        locationClient,
        logger,
      }),
      recommendationService: createRecommendationService({
        repositories,
        events,
        logger,
        serviceClient,
      }),
      approvalService: null,
    };
    reliefServices.approvalService = createApprovalService({
      repositories,
      matching,
      inventoryService,
      assignmentService,
      volunteers: authRepositories.volunteers,
      events,
      logger,
    });
    reliefServices.autoDispatchService = createAutoDispatchService({
      config,
      repositories,
      serviceClient,
      inventoryService,
      approvalService: reliefServices.approvalService,
      logger,
    });
    if (events?.setRecommendationService) events.setRecommendationService(reliefServices.recommendationService);
  }

  const adminService = overrides.adminService || createAdminService({
    config,
    auditRepo,
    s3,
    publicS3,
    events,
    logger,
    authService,
    reliefServices,
  });

  const app = express();
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '5mb' }));
  app.use(correlation);
  app.use(stripIdentityHeaders);
  app.use(createAuthMiddleware(config, { authService }));
  app.use('/api', createRateLimiter(config));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: config.serviceName, appEnv: config.appEnv, timestamp: new Date().toISOString() });
  });
  app.get('/api/health/services', (_req, res) => {
    res.json({
      api: 'UP',
      ai: config.aiServiceUrl,
      timestamp: new Date().toISOString(),
      services: { auth: 'in-process', relief: 'in-process', admin: 'in-process', notifications: 'in-process' },
    });
  });

  app.use(createAuthRoutes({ config, service: authService }));
  app.use(createReliefRoutes({ config, services: reliefServices }));
  app.use(createAdminRoutes({ config, service: adminService }));
  app.use(createNotificationRoutes({ config, service: notificationService }));

  app.use((req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.originalUrl}` },
    });
  });
  app.use(errorHandler(logger));

  return {
    app,
    config,
    logger,
    services: { authService, reliefServices, adminService, notificationService, events },
  };
}

const isMain = path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url);
if (isMain) {
  const { app, config, logger } = createApp();
  app.listen(config.port, () => logger.info(`WarmthOS API listening on ${config.port}`, { appEnv: config.appEnv }));
}
