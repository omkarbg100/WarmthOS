import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';
import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import { loadConfig } from './config/env.js';

function awsOptions(config) {
  const base = { region: config.awsRegion };
  if (config.awsEndpoint) {
    base.endpoint = config.awsEndpoint;
    base.credentials = { accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test', secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test' };
  }
  return base;
}

function safeExecutionName(requestId, messageId) {
  return `warmthos-${requestId}-${messageId || Date.now()}`.replace(/[^a-zA-Z0-9-_]/g, '-').slice(0, 80);
}

function workflowInput(config, requestId, messageId) {
  return {
    requestId,
    reliefBaseUrl: config.reliefServiceUrl,
    aiBaseUrl: config.aiServiceUrl,
    workflowEventsQueueUrl: config.queues.workflowEvents || '',
    notificationsQueueUrl: config.queues.notifications || '',
    internalSecret: config.internalServiceSecret,
    connectionArn: config.stepFunctionsHttpConnectionArn || '',
    triggeredBy: messageId || '',
  };
}

async function callJson(url, body, secret) {
  const resp = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-secret': secret }, body: JSON.stringify(body) });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data?.error?.message || data?.detail || `HTTP ${resp.status}`);
  return data;
}

export function createRunner(config = loadConfig(), deps = {}) {
  const sqs = deps.sqs || new SQSClient(awsOptions(config));
  const sfn = deps.sfn || new SFNClient(awsOptions(config));
  let timer = null;
  let running = false;
  const stats = { processed: 0, failed: 0 };

  // Local in-process workflow (no Step Functions): AI analysis + recommendation.
  async function processLocalMessage(msg) {
    const body = JSON.parse(msg.Body || '{}');
    const requestId = body.requestId;
    if (!requestId) return;
    const recommendation = await callJson(`${config.aiServiceUrl}/api/ai/analyze-request`, { requestId }, config.internalServiceSecret);
    await callJson(`${config.reliefServiceUrl}/internal/relief/recommendations`, recommendation, config.internalServiceSecret);
    stats.processed += 1;
  }

  // AWS bridge: each AI-analysis message starts one Step Functions execution.
  async function processStartExecutionMessage(msg) {
    const body = JSON.parse(msg.Body || '{}');
    const requestId = body.requestId;
    if (!requestId) return;
    await sfn.send(new StartExecutionCommand({
      stateMachineArn: config.stepFunctionsReliefArn,
      name: safeExecutionName(requestId, msg.MessageId),
      input: JSON.stringify(workflowInput(config, requestId, msg.MessageId)),
    }));
    stats.processed += 1;
  }

  function activeProcessor() {
    if (config.workflowTriggerMode === 'stepfunctions') return processStartExecutionMessage;
    return processLocalMessage;
  }

  async function pollOnce() {
    if (!config.queues.aiAnalysis) return 0;
    const processor = activeProcessor();
    const resp = await sqs.send(new ReceiveMessageCommand({ QueueUrl: config.queues.aiAnalysis, MaxNumberOfMessages: 5, WaitTimeSeconds: 1, VisibilityTimeout: 60 }));
    const messages = resp.Messages || [];
    for (const m of messages) {
      try {
        await processor(m);
        await sqs.send(new DeleteMessageCommand({ QueueUrl: config.queues.aiAnalysis, ReceiptHandle: m.ReceiptHandle }));
      } catch (err) {
        stats.failed += 1;
        console.log(JSON.stringify({ level: 'error', service: 'workflow-runner', message: err.message, messageId: m.MessageId }));
      }
    }
    return messages.length;
  }

  function start() {
    if (running || config.nodeEnv === 'test') return;
    if (config.workflowTriggerMode === 'stepfunctions' && !config.stepFunctionsReliefArn) {
      console.log(JSON.stringify({ level: 'error', service: 'workflow-runner', message: 'stepfunctions trigger mode requires STEP_FUNCTIONS_RELIEF_ARN; poller disabled' }));
      return;
    }
    if (config.workflowTriggerMode !== 'stepfunctions' && !config.isLocal) {
      console.log(JSON.stringify({ level: 'info', service: 'workflow-runner', message: 'APP_ENV=aws without stepfunctions trigger mode; local poller disabled' }));
      return;
    }
    running = true;
    const loop = async () => { try { await pollOnce(); } catch (e) { console.log(JSON.stringify({ level: 'error', service: 'workflow-runner', message: e.message })); } timer = setTimeout(loop, config.pollIntervalMs); };
    timer = setTimeout(loop, 1500);
    console.log(JSON.stringify({ level: 'info', service: 'workflow-runner', message: 'Workflow poller started', mode: config.workflowTriggerMode, queue: config.queues.aiAnalysis }));
  }
  function stop() { running = false; if (timer) clearTimeout(timer); }
  return { start, stop, pollOnce, stats };
}

export function runnerMode(config) {
  if (config.workflowTriggerMode === 'stepfunctions') return 'stepfunctions-trigger';
  return config.isLocal ? 'local-poller' : 'disabled';
}

export function createApp(overrides = {}) {
  const config = loadConfig(overrides.config || {});
  const runner = overrides.runner || createRunner(config, overrides.deps || overrides);
  const app = express();
  app.get('/health', (_req, res) => res.json({ status: 'ok', service: config.serviceName, appEnv: config.appEnv, mode: runnerMode(config), ...runner.stats }));
  return { app, config, runner };
}

const isMain = path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url);
if (isMain) {
  const { app, config, runner } = createApp();
  app.listen(config.port, () => { console.log(JSON.stringify({ level: 'info', service: 'workflow-runner', message: `Listening on ${config.port}`, appEnv: config.appEnv, mode: runnerMode(config) })); runner.start(); });
}
