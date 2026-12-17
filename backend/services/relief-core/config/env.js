import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

export function loadConfig(overrides = {}) {
  const appEnv = (process.env.APP_ENV || 'local').toLowerCase();
  const isLocal = appEnv !== 'aws';
  return {
    serviceName: 'relief-core',
    port: Number(process.env.PORT || process.env.RELIEF_PORT || 3002),
    appEnv,
    isLocal,
    nodeEnv: process.env.NODE_ENV || 'development',
    logLevel: process.env.LOG_LEVEL || 'info',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    awsRegion: process.env.AWS_REGION || 'us-east-1',
    awsEndpoint: isLocal ? process.env.AWS_ENDPOINT_URL || '' : '',
    s3PublicEndpoint: isLocal ? process.env.S3_PUBLIC_ENDPOINT || process.env.AWS_ENDPOINT_URL || '' : '',
    internalServiceSecret: process.env.INTERNAL_SERVICE_SECRET || '<local-internal-secret>',
    presignExpiresSec: Number(process.env.S3_PRESIGN_EXPIRES_SEC || 900),
    redisUrl: process.env.REDIS_URL || '',
    redisPrefix: process.env.REDIS_KEY_PREFIX || 'warmthos:',
    cacheTtlSec: Number(process.env.RELIEF_CACHE_TTL_SEC || 60),
    lowInventoryThreshold: Number(process.env.LOW_INVENTORY_THRESHOLD || 5),
    lowInventoryAlertWindowMinutes: Number(process.env.LOW_INVENTORY_ALERT_WINDOW_MINUTES || 360),
    unclaimedAssignmentMinutes: Number(process.env.UNCLAIMED_ASSIGNMENT_MINUTES || 30),
    expiredAssignmentAlertWindowMinutes: Number(process.env.EXPIRED_ASSIGNMENT_ALERT_WINDOW_MINUTES || 60),
    locationPlaceIndex: process.env.LOCATION_PLACE_INDEX || 'warmthos-place-index',
    locationRouteCalculator: process.env.LOCATION_ROUTE_CALCULATOR || 'warmthos-route-calculator',
    services: {
      auth: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
      ai: process.env.AI_SERVICE_URL || 'http://localhost:3003',
    },
    tables: {
      requests: process.env.DDB_REQUESTS_TABLE || 'warmthos-relief-requests',
      inventory: process.env.DDB_INVENTORY_TABLE || 'warmthos-inventory',
      inventoryHistory: process.env.DDB_INVENTORY_HISTORY_TABLE || 'warmthos-inventory-history',
      recommendations: process.env.DDB_RECOMMENDATIONS_TABLE || 'warmthos-recommendations',
      assignments: process.env.DDB_ASSIGNMENTS_TABLE || 'warmthos-assignments',
    },
    buckets: {
      attachments: process.env.S3_ATTACHMENTS_BUCKET || 'warmthos-relief-attachments',
      deliveryProofs: process.env.S3_DELIVERY_PROOFS_BUCKET || 'warmthos-delivery-proofs',
    },
    queues: {
      aiAnalysis: process.env.SQS_AI_ANALYSIS_QUEUE_URL || '',
      notifications: process.env.SQS_NOTIFICATIONS_QUEUE_URL || '',
      workflowEvents: process.env.SQS_WORKFLOW_EVENTS_QUEUE_URL || '',
    },
    ...overrides,
  };
}
