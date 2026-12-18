import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

function parseEventRouting(value) {
  if (!value) return {};
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function loadConfig(overrides = {}) {
  const appEnv = (overrides.appEnv || process.env.APP_ENV || 'local').toLowerCase();
  const isLocal = appEnv !== 'aws';
  const isProd = (process.env.NODE_ENV || 'development') === 'production';
  const cognitoUserPoolId = process.env.COGNITO_USER_POOL_ID || '';
  const cognitoRegion = process.env.COGNITO_REGION || process.env.AWS_REGION || 'us-east-1';
  const derivedIssuer = cognitoUserPoolId
    ? `https://cognito-idp.${cognitoRegion}.amazonaws.com/${cognitoUserPoolId}`
    : '';

  const config = {
    serviceName: overrides.serviceName || process.env.SERVICE_NAME || 'warmthos-api',
    port: num(overrides.port || process.env.PORT, 3000),
    appEnv,
    isLocal,
    isProd,
    nodeEnv: process.env.NODE_ENV || 'development',
    corsOrigin: overrides.corsOrigin || process.env.CORS_ORIGIN || process.env.FRONTEND_URL || 'http://localhost:5173',
    awsRegion: overrides.awsRegion || process.env.AWS_REGION || 'us-east-1',
    awsEndpoint: overrides.awsEndpoint ?? (isLocal ? process.env.AWS_ENDPOINT_URL || 'http://localhost:4566' : undefined),
    s3PublicEndpoint: overrides.s3PublicEndpoint ?? (isLocal ? process.env.S3_PUBLIC_ENDPOINT || process.env.AWS_ENDPOINT_URL || 'http://localhost:4566' : undefined),
    internalServiceSecret:
      overrides.internalServiceSecret || process.env.INTERNAL_SERVICE_SECRET || (isLocal ? '<local-internal-secret>' : ''),
    jwtSecret: overrides.jwtSecret || process.env.JWT_SECRET || (isLocal ? '<local-jwt-secret>' : ''),
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
    jwtIssuer: process.env.JWT_ISSUER || 'warmthos-local',
    jwtAudience: process.env.JWT_AUDIENCE || 'warmthos-api',
    authMode: (process.env.AUTH_MODE || (isLocal ? 'local' : 'aws')).toLowerCase(),
    cognitoUserPoolId,
    cognitoRegion,
    cognitoIssuer: process.env.COGNITO_ISSUER || derivedIssuer,
    aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:3003',
    presignExpiresSec: num(process.env.S3_PRESIGN_EXPIRES_SEC || process.env.PRESIGN_EXPIRES_SEC, 900),
    cacheTtlSec: num(process.env.RELIEF_CACHE_TTL_SEC, 60),
    cacheKeyPrefix: process.env.CACHE_KEY_PREFIX || process.env.REDIS_KEY_PREFIX || 'warmthos:',
    rateLimitWindowMs: num(process.env.RATE_LIMIT_WINDOW_MS, 60000),
    rateLimitMax: num(process.env.RATE_LIMIT_MAX_REQUESTS, 120),
    locationPlaceIndex: process.env.LOCATION_PLACE_INDEX || '',
    locationRouteCalculator: process.env.LOCATION_ROUTE_CALCULATOR || '',
    lowInventoryThreshold: num(process.env.LOW_INVENTORY_THRESHOLD, 5),
    lowInventoryAlertWindowMinutes: num(process.env.LOW_INVENTORY_ALERT_WINDOW_MINUTES, 360),
    unclaimedAssignmentMinutes: num(process.env.UNCLAIMED_ASSIGNMENT_MINUTES, 30),
    liveBoardStaleMinutes: num(process.env.LIVE_BOARD_STALE_MINUTES, 15),
    autoDispatchNgoRadiusKm: num(process.env.AUTO_DISPATCH_NGO_RADIUS_KM, 100),
    expiredAssignmentAlertWindowMinutes: num(process.env.EXPIRED_ASSIGNMENT_ALERT_WINDOW_MINUTES, 60),
    pendingRequestSlaMinutes: num(process.env.PENDING_REQUEST_SLA_MINUTES, 15),
    pendingRequestSlaAlertWindowMinutes: num(process.env.PENDING_REQUEST_SLA_ALERT_WINDOW_MINUTES, 60),
    processedEventTtlSec: num(process.env.PROCESSED_EVENT_TTL_SEC, 604800),
    eventRouting: parseEventRouting(process.env.NOTIFICATION_EVENT_ROUTING || process.env.EVENT_ROUTING || '{}'),
    tables: {
      users: process.env.DDB_USERS_TABLE || process.env.DYNAMODB_TABLE_USERS || 'warmthos-users',
      ngos: process.env.DDB_NGOS_TABLE || process.env.DYNAMODB_TABLE_NGOS || 'warmthos-ngos',
      volunteers: process.env.DDB_VOLUNTEERS_TABLE || process.env.DYNAMODB_TABLE_VOLUNTEERS || 'warmthos-volunteers',
      requests: process.env.DDB_REQUESTS_TABLE || process.env.DYNAMODB_TABLE_REQUESTS || 'warmthos-relief-requests',
      inventory: process.env.DDB_INVENTORY_TABLE || process.env.DYNAMODB_TABLE_INVENTORY || 'warmthos-inventory',
      inventoryHistory: process.env.DDB_INVENTORY_HISTORY_TABLE || process.env.DYNAMODB_TABLE_INVENTORY_HISTORY || 'warmthos-inventory-history',
      recommendations: process.env.DDB_RECOMMENDATIONS_TABLE || process.env.DYNAMODB_TABLE_RECOMMENDATIONS || 'warmthos-recommendations',
      assignments: process.env.DDB_ASSIGNMENTS_TABLE || process.env.DYNAMODB_TABLE_ASSIGNMENTS || 'warmthos-assignments',
      auditLogs: process.env.DDB_AUDIT_LOGS_TABLE || process.env.DYNAMODB_TABLE_AUDIT || 'warmthos-audit-logs',
      audit: process.env.DDB_AUDIT_LOGS_TABLE || process.env.DYNAMODB_TABLE_AUDIT || 'warmthos-audit-logs',
      notifications: process.env.DDB_NOTIFICATIONS_TABLE || process.env.DYNAMODB_TABLE_NOTIFICATIONS || 'warmthos-notifications',
      processedEvents: process.env.DDB_PROCESSED_EVENTS_TABLE || process.env.DYNAMODB_TABLE_IDEMPOTENCY || 'warmthos-processed-events',
      idempotency: process.env.DDB_PROCESSED_EVENTS_TABLE || process.env.DYNAMODB_TABLE_IDEMPOTENCY || 'warmthos-processed-events',
    },
    buckets: {
      ngoDocuments: process.env.S3_BUCKET || process.env.S3_NGO_DOCUMENTS_BUCKET || process.env.S3_DOCUMENTS_BUCKET || 'warmthos-storage',
      attachments: process.env.S3_BUCKET || process.env.S3_ATTACHMENTS_BUCKET || 'warmthos-storage',
      deliveryProofs: process.env.S3_BUCKET || process.env.S3_DELIVERY_PROOFS_BUCKET || 'warmthos-storage',
      proofs: process.env.S3_BUCKET || process.env.S3_DELIVERY_PROOFS_BUCKET || 'warmthos-storage',
      auditReports: process.env.S3_BUCKET || process.env.S3_AUDIT_REPORTS_BUCKET || 'warmthos-storage',
    },
    services: {
      ai: process.env.AI_SERVICE_URL || 'http://localhost:3003',
    },
    ...overrides,
  };

  if (config.authMode === 'aws' && isProd && !config.cognitoIssuer) {
    throw new Error('COGNITO_ISSUER or COGNITO_USER_POOL_ID is required when AUTH_MODE=aws in production');
  }
  if (config.authMode !== 'aws' && isProd && !process.env.JWT_SECRET && !overrides.jwtSecret) {
    throw new Error('JWT_SECRET is required when APP_ENV=aws/NODE_ENV=production in local auth mode');
  }
  if (isProd && !process.env.INTERNAL_SERVICE_SECRET && !overrides.internalServiceSecret) {
    throw new Error('INTERNAL_SERVICE_SECRET is required when APP_ENV=aws/NODE_ENV=production');
  }
  return config;
}
