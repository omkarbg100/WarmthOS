import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, createRunner } from '../index.js';
test('workflow runner health', async () => {
  const { app } = createApp({ config: { nodeEnv:'test', appEnv:'local', isLocal:true, port:0, queues:{} }, runner: { stats:{ processed:0, failed:0 }, start(){}, stop(){} } });
  const server = app.listen(0,'127.0.0.1');
  await new Promise(r=>server.once('listening',r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const res = await (await fetch(`${url}/health`)).json();
  assert.equal(res.service,'workflow-runner');
  assert.equal(res.mode,'local-poller');
  server.close();
});

test('stepfunctions trigger mode starts one execution per AI message', async () => {
  const sqsSent = [];
  const sfnSent = [];
  const config = {
    nodeEnv: 'test', appEnv: 'aws', isLocal: false, awsRegion: 'us-east-1',
    queues: { aiAnalysis: 'ai-q', workflowEvents: 'wq', notifications: 'nq' },
    workflowTriggerMode: 'stepfunctions', stepFunctionsReliefArn: 'arn:sm', stepFunctionsHttpConnectionArn: 'conn',
    internalServiceSecret: 's', reliefServiceUrl: 'http://relief', aiServiceUrl: 'http://ai', pollIntervalMs: 1,
  };
  const sqs = { send: async (cmd) => { sqsSent.push(cmd.constructor.name); if (cmd.constructor.name === 'ReceiveMessageCommand') return { Messages: [{ MessageId: 'm1', ReceiptHandle: 'rh', Body: JSON.stringify({ requestId: 'r1' }) }] }; return {}; } };
  const sfn = { send: async (cmd) => { sfnSent.push(cmd.input); return {}; } };
  const runner = createRunner(config, { sqs, sfn });
  const n = await runner.pollOnce();
  assert.equal(n, 1);
  assert.equal(sfnSent.length, 1);
  assert.equal(sfnSent[0].stateMachineArn, 'arn:sm');
  const input = JSON.parse(sfnSent[0].input);
  assert.equal(input.requestId, 'r1');
  assert.equal(input.connectionArn, 'conn');
  assert.equal(input.workflowEventsQueueUrl, 'wq');
  assert.ok(sqsSent.includes('DeleteMessageCommand'));
});
