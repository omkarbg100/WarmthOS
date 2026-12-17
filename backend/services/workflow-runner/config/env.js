import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
export function loadConfig(overrides = {}) {
  const appEnv = (process.env.APP_ENV || 'local').toLowerCase();
  const isLocal = appEnv !== 'aws';
  return {
    serviceName: 'workflow-runner',
    port: Number(process.env.PORT || process.env.WORKFLOW_PORT || 3006),
    appEnv, isLocal, nodeEnv: process.env.NODE_ENV || 'development',
    awsRegion: process.env.AWS_REGION || 'us-east-1',
    awsEndpoint: isLocal ? process.env.AWS_ENDPOINT_URL || '' : '',
    internalServiceSecret: process.env.INTERNAL_SERVICE_SECRET || '<local-internal-secret>',
    aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:3003',
    reliefServiceUrl: process.env.RELIEF_SERVICE_URL || 'http://localhost:3002',
    queues: {
      aiAnalysis: process.env.SQS_AI_ANALYSIS_QUEUE_URL || '',
      workflowEvents: process.env.SQS_WORKFLOW_EVENTS_QUEUE_URL || '',
      notifications: process.env.SQS_NOTIFICATIONS_QUEUE_URL || '',
    },
    // local => in-process AI poller; stepfunctions => SQS->StepFunctions bridge.
    workflowTriggerMode: (process.env.WORKFLOW_TRIGGER_MODE || (isLocal ? 'local' : 'stepfunctions')).toLowerCase(),
    stepFunctionsReliefArn: process.env.STEP_FUNCTIONS_RELIEF_ARN || '',
    stepFunctionsHttpConnectionArn: process.env.STEP_FUNCTIONS_HTTP_CONNECTION_ARN || '',
    pollIntervalMs: Number(process.env.WORKFLOW_POLL_MS || 5000),
    ...overrides,
  };
}
