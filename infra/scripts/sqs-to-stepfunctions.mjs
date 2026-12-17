#!/usr/bin/env node
// SQS-to-StepFunctions trigger: starts a relief workflow execution for every AI analysis request.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';
import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';

const region = process.env.AWS_REGION || 'us-east-1';
const endpoint = process.env.AWS_ENDPOINT_URL || undefined;
const credentials = endpoint ? { accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test', secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test' } : undefined;

const sqs = new SQSClient({ region, endpoint, credentials });
const sfn = new SFNClient({ region, endpoint, credentials });

const queueUrl = process.env.SQS_AI_ANALYSIS_QUEUE_URL || '';
const stateMachineArn = process.env.STEP_FUNCTIONS_RELIEF_ARN || '';
const pollIntervalMs = Number(process.env.POLL_INTERVAL_MS || 5000);

if (!queueUrl) throw new Error('SQS_AI_ANALYSIS_QUEUE_URL is required');
if (!stateMachineArn) throw new Error('STEP_FUNCTIONS_RELIEF_ARN is required');

function workflowInput(requestId, messageId) {
  return {
    requestId,
    reliefBaseUrl: process.env.RELIEF_SERVICE_URL || 'http://relief-core:3002',
    aiBaseUrl: process.env.AI_SERVICE_URL || 'http://ai-agent:3003',
    workflowEventsQueueUrl: process.env.SQS_WORKFLOW_EVENTS_QUEUE_URL || '',
    notificationsQueueUrl: process.env.SQS_NOTIFICATIONS_QUEUE_URL || '',
    internalSecret: process.env.INTERNAL_SERVICE_SECRET || '',
    connectionArn: process.env.STEP_FUNCTIONS_HTTP_CONNECTION_ARN || '',
    triggeredBy: messageId,
  };
}

export async function processMessage(message) {
  const body = JSON.parse(message.Body || '{}');
  const requestId = body.requestId;
  if (!requestId) return false;
  const safeName = `warmthos-${requestId}-${message.MessageId || Date.now()}`.replace(/[^a-zA-Z0-9-_]/g, '-').slice(0, 80);
  await sfn.send(
    new StartExecutionCommand({
      stateMachineArn,
      name: safeName,
      input: JSON.stringify(workflowInput(requestId, message.MessageId || '')),
    }),
  );
  await sqs.send(new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle: message.ReceiptHandle }));
  return true;
}

export async function pollOnce() {
  const resp = await sqs.send(
    new ReceiveMessageCommand({ QueueUrl: queueUrl, MaxNumberOfMessages: 5, WaitTimeSeconds: 5, VisibilityTimeout: 60 }),
  );
  const messages = resp.Messages || [];
  for (const message of messages) {
    try {
      await processMessage(message);
    } catch (err) {
      console.error(JSON.stringify({ level: 'error', message: err.message, messageId: message.MessageId }));
    }
  }
  return messages.length;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain || process.env.SQS_STEPFUNCTIONS_RUN === '1') {
  console.log(JSON.stringify({ level: 'info', message: 'SQS-to-StepFunctions trigger started', queueUrl, stateMachineArn }));
  for (;;) {
    try { await pollOnce(); } catch (err) { console.error(JSON.stringify({ level: 'error', message: err.message })); }
    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }
}
