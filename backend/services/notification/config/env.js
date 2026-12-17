import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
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
  const appEnv = (process.env.APP_ENV || 'local').toLowerCase();
  const isLocal = appEnv !== 'aws';
  return {
    serviceName: 'notification', port: Number(process.env.PORT || process.env.NOTIFICATION_PORT || 3005),
    appEnv, isLocal, nodeEnv: process.env.NODE_ENV || 'development', logLevel: process.env.LOG_LEVEL || 'info',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    awsRegion: process.env.AWS_REGION || 'us-east-1',
    awsEndpoint: isLocal ? process.env.AWS_ENDPOINT_URL || '' : '',
    internalServiceSecret: process.env.INTERNAL_SERVICE_SECRET || '<local-internal-secret>',
    tables: { notifications: process.env.DDB_NOTIFICATIONS_TABLE || 'warmthos-notifications', processedEvents: process.env.DDB_PROCESSED_EVENTS_TABLE || 'warmthos-processed-events', users: process.env.DDB_USERS_TABLE || 'warmthos-users' },
    queues: { notifications: process.env.SQS_NOTIFICATIONS_QUEUE_URL || '' },
    pollIntervalMs: Number(process.env.NOTIFICATION_POLL_MS || 5000),
    processedEventTtlSec: Number(process.env.PROCESSED_EVENT_TTL_SEC || 604800),
    eventRouting: parseEventRouting(process.env.NOTIFICATION_EVENT_ROUTING || process.env.EVENT_ROUTING || '{}'),
    ...overrides,
  };
}
