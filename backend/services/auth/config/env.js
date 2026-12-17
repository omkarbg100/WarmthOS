import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

export function loadConfig(overrides = {}) {
  const appEnv = (process.env.APP_ENV || 'local').toLowerCase();
  const isLocal = appEnv !== 'aws';
  return {
    serviceName: 'auth',
    port: Number(process.env.PORT || process.env.AUTH_PORT || 3001),
    appEnv,
    isLocal,
    nodeEnv: process.env.NODE_ENV || 'development',
    logLevel: process.env.LOG_LEVEL || 'info',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    awsRegion: process.env.AWS_REGION || 'us-east-1',
    awsEndpoint: isLocal ? process.env.AWS_ENDPOINT_URL || '' : '',
    s3PublicEndpoint: isLocal ? process.env.S3_PUBLIC_ENDPOINT || process.env.AWS_ENDPOINT_URL || '' : '',
    jwtSecret: process.env.JWT_SECRET || '<local-jwt-secret>',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
    internalServiceSecret: process.env.INTERNAL_SERVICE_SECRET || '<local-internal-secret>',
    presignExpiresSec: Number(process.env.S3_PRESIGN_EXPIRES_SEC || 900),
    rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
    rateLimitMax: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 120),
    tables: {
      users: process.env.DDB_USERS_TABLE || 'warmthos-users',
      ngos: process.env.DDB_NGOS_TABLE || 'warmthos-ngos',
      volunteers: process.env.DDB_VOLUNTEERS_TABLE || 'warmthos-volunteers',
    },
    buckets: {
      ngoDocuments: process.env.S3_NGO_DOCUMENTS_BUCKET || 'warmthos-ngo-documents',
    },
    ...overrides,
  };
}
