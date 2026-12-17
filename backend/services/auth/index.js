import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { loadConfig } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { createDocumentClient, createS3Client } from './lib/aws.js';
import { correlation, errorHandler } from './lib/http.js';
import { createUserRepository } from './repositories/userRepository.js';
import { createNgoRepository } from './repositories/ngoRepository.js';
import { createVolunteerRepository } from './repositories/volunteerRepository.js';
import { createAuthService } from './services/authService.js';
import { createAuthRoutes } from './routes/auth.routes.js';

export function createApp(overrides = {}) {
  const config = loadConfig(overrides.config || {});
  const logger = overrides.logger || createLogger(config.serviceName);

  let service = overrides.service;
  if (!service) {
    const ddb = overrides.ddb || createDocumentClient(config);
    const s3 = overrides.s3 || createS3Client(config);
    const publicS3 = overrides.publicS3 || createS3Client(config, { publicEndpoint: true });
    const repositories = {
      users: createUserRepository({ config, ddb }),
      ngos: createNgoRepository({ config, ddb }),
      volunteers: createVolunteerRepository({ config, ddb }),
    };
    service = createAuthService({ config, repositories, s3, publicS3, logger });
  }

  const app = express();
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '2mb' }));
  app.use(correlation);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: config.serviceName, appEnv: config.appEnv, timestamp: new Date().toISOString() });
  });

  app.use(createAuthRoutes({ config, service }));

  app.use((req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.originalUrl}` },
    });
  });

  app.use(errorHandler(logger));

  return { app, config, logger, service };
}

const isMain = path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url);
if (isMain) {
  const { app, config, logger } = createApp();
  app.listen(config.port, () => logger.info(`Auth service listening on ${config.port}`, { appEnv: config.appEnv }));
}
