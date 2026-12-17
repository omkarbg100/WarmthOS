import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
export function loadConfig(overrides = {}) {
  const appEnv = (process.env.APP_ENV || 'local').toLowerCase();
  const isLocal = appEnv !== 'aws';
  return {
    serviceName: 'admin-audit', port: Number(process.env.PORT || process.env.ADMIN_PORT || 3004),
    appEnv, isLocal, nodeEnv: process.env.NODE_ENV || 'development', logLevel: process.env.LOG_LEVEL || 'info',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    awsRegion: process.env.AWS_REGION || 'us-east-1',
    awsEndpoint: isLocal ? process.env.AWS_ENDPOINT_URL || '' : '',
    s3PublicEndpoint: isLocal ? process.env.S3_PUBLIC_ENDPOINT || process.env.AWS_ENDPOINT_URL || '' : '',
    internalServiceSecret: process.env.INTERNAL_SERVICE_SECRET || '<local-internal-secret>',
    presignExpiresSec: Number(process.env.S3_PRESIGN_EXPIRES_SEC || 900),
    services: { auth: process.env.AUTH_SERVICE_URL || 'http://localhost:3001', relief: process.env.RELIEF_SERVICE_URL || 'http://localhost:3002' },
    tables: { auditLogs: process.env.DDB_AUDIT_LOGS_TABLE || 'warmthos-audit-logs' },
    buckets: { auditReports: process.env.S3_AUDIT_REPORTS_BUCKET || 'warmthos-audit-reports', ngoDocuments: process.env.S3_NGO_DOCUMENTS_BUCKET || 'warmthos-ngo-documents' },
    queues: {
      notifications: process.env.SQS_NOTIFICATIONS_QUEUE_URL || '',
      workflowEvents: process.env.SQS_WORKFLOW_EVENTS_QUEUE_URL || '',
    },
    pollIntervalMs: Number(process.env.ADMIN_WORKFLOW_POLL_MS || process.env.WORKFLOW_POLL_MS || 5000),
    stepFunctionsReliefArn: process.env.STEP_FUNCTIONS_RELIEF_ARN || '',
    pendingRequestSlaMinutes: Number(process.env.PENDING_REQUEST_SLA_MINUTES || 15),
    pendingRequestSlaAlertWindowMinutes: Number(process.env.PENDING_REQUEST_SLA_ALERT_WINDOW_MINUTES || 60),
    lowInventoryThreshold: Number(process.env.LOW_INVENTORY_THRESHOLD || 5),
    ...overrides,
  };
}
