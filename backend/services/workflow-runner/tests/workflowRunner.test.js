import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.js';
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
