import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export function loadConfig(overrides = {}) {
  const appEnv = (process.env.APP_ENV || 'local').toLowerCase();
  const isLocal = appEnv !== 'aws';
  return {
    port: Number(process.env.PORT || process.env.GATEWAY_PORT || 3000),
    nodeEnv: process.env.NODE_ENV || 'development',
    appEnv,
    isLocal,
    authMode: isLocal ? 'local' : 'aws',
    awsEndpoint: isLocal ? process.env.AWS_ENDPOINT_URL || '' : '',
    jwtSecret: process.env.JWT_SECRET || '<local-jwt-secret>',
    cognitoIssuer: process.env.COGNITO_ISSUER || '',
    cognitoClientId: process.env.COGNITO_CLIENT_ID || '',
    internalServiceSecret:
      process.env.INTERNAL_SERVICE_SECRET || '<local-internal-secret>',
    corsOrigin: process.env.CORS_ORIGIN || process.env.FRONTEND_URL || 'http://localhost:5173',
    redisUrl: process.env.REDIS_URL || '',
    rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
    rateLimitMax: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 120),
    services: {
      auth: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
      relief: process.env.RELIEF_SERVICE_URL || 'http://localhost:3002',
      ai: process.env.AI_SERVICE_URL || 'http://localhost:3003',
      admin: process.env.ADMIN_SERVICE_URL || 'http://localhost:3004',
      notifications: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3005',
    },
    ...overrides,
  };
}
