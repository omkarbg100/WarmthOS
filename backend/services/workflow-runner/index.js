import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';
import { loadConfig } from './config/env.js';

function sqsClient(config) {
  const base = { region: config.awsRegion };
  if (config.awsEndpoint) {
    base.endpoint = config.awsEndpoint;
    base.credentials = { accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test', secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test' };
  }
  return new SQSClient(base);
}

async function callJson(url, body, secret) {
  const resp = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-secret': secret }, body: JSON.stringify(body) });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data?.error?.message || data?.detail || `HTTP ${resp.status}`);
  return data;
}

export function createRunner(config = loadConfig(), deps = {}) {
  const sqs = deps.sqs || sqsClient(config);
  let timer = null;
  let running = false;
  const stats = { processed: 0, failed: 0 };

  async function processMessage(msg) {
    const body = JSON.parse(msg.Body || '{}');
    const requestId = body.requestId;
    if (!requestId) return;
    const recommendation = await callJson(`${config.aiServiceUrl}/api/ai/analyze-request`, { requestId }, config.internalServiceSecret);
    await callJson(`${config.reliefServiceUrl}/internal/relief/recommendations`, recommendation, config.internalServiceSecret);
    stats.processed += 1;
  }

  async function pollOnce() {
    if (!config.queues.aiAnalysis) return 0;
    const resp = await sqs.send(new ReceiveMessageCommand({ QueueUrl: config.queues.aiAnalysis, MaxNumberOfMessages: 5, WaitTimeSeconds: 1, VisibilityTimeout: 60 }));
    const messages = resp.Messages || [];
    for (const m of messages) {
      try {
        await processMessage(m);
        await sqs.send(new DeleteMessageCommand({ QueueUrl: config.queues.aiAnalysis, ReceiptHandle: m.ReceiptHandle }));
      } catch (err) {
        stats.failed += 1;
        console.log(JSON.stringify({ level:'error', service:'workflow-runner', message: err.message, messageId: m.MessageId }));
      }
    }
    return messages.length;
  }

  function start() {
    if (running || config.nodeEnv === 'test') return;
    if (!config.isLocal) {
      console.log(JSON.stringify({ level:'info', service:'workflow-runner', message:'APP_ENV=aws; local poller disabled (Step Functions owns orchestration)' }));
      return;
    }
    running = true;
    const loop = async () => { try { await pollOnce(); } catch (e) { console.log(JSON.stringify({ level:'error', service:'workflow-runner', message:e.message })); } timer = setTimeout(loop, config.pollIntervalMs); };
    timer = setTimeout(loop, 1500);
    console.log(JSON.stringify({ level:'info', service:'workflow-runner', message:'Local workflow poller started', queue: config.queues.aiAnalysis }));
  }
  function stop(){ running=false; if(timer) clearTimeout(timer); }
  return { start, stop, pollOnce, stats };
}

export function createApp(overrides = {}) {
  const config = loadConfig(overrides.config || {});
  const runner = overrides.runner || createRunner(config, overrides);
  const app = express();
  app.get('/health', (_req,res)=> res.json({ status:'ok', service: config.serviceName, appEnv: config.appEnv, mode: config.isLocal ? 'local-poller' : 'aws-stepfunctions', ...runner.stats }));
  return { app, config, runner };
}

const isMain = path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url);
if (isMain) {
  const { app, config, runner } = createApp();
  app.listen(config.port, () => { console.log(JSON.stringify({ level:'info', service:'workflow-runner', message:`Listening on ${config.port}`, appEnv: config.appEnv })); runner.start(); });
}
