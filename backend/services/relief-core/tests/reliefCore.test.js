import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.js';
import { haversineKm, regionFallback } from '../lib/geo.js';
import { createRequestSchema } from '../validators/reliefValidator.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

test('geo helpers', () => {
  const d = haversineKm({ latitude: 28.6, longitude: 77.2 }, { latitude: 28.7, longitude: 77.2 });
  assert.ok(d > 10 && d < 12);
  assert.equal(regionFallback('Delhi').latitude, 28.6139);
  assert.equal(regionFallback('unknown-region'), null);
});

test('create request schema validates commitment fields', () => {
  const bad = createRequestSchema.safeParse({ region: 'Delhi', assistanceType: 'BLANKETS', quantity: 0, description: 'x' });
  assert.equal(bad.success, false);
  const good = createRequestSchema.safeParse({
    region: 'Delhi',
    assistanceType: 'BLANKETS',
    quantity: 2,
    description: 'Need blankets',
  });
  assert.equal(good.success, true);
  assert.equal(good.data.urgency, 'MEDIUM');
});

test('relief http: health, create request, summary, internal approve secret', async () => {
  const fakeServices = {
    requestService: {
      async createRequest(user, input) {
        return { requestId: 'req_1', citizenId: user.userId, ...input, status: 'SUBMITTED' };
      },
      async listRequests() {
        return [];
      },
    },
    inventoryService: {
      async regionalSummary(region) {
        return { region, totals: { BLANKETS: { available: 10 } }, items: [] };
      },
      async upsert() {
        return { ngoId: 'ngo_1' };
      },
    },
    recommendationService: { async listByRequest() { return []; }, async listByNgo() { return []; } },
    assignmentService: { async list() { return []; } },
    approvalService: {
      async approve(input) {
        return { assignment: { assignmentId: 'asg_1', requestId: input.requestId }, validation: { valid: true } };
      },
      async reject() {
        return {};
      },
    },
  };

  const { app } = createApp({
    config: { nodeEnv: 'test', internalServiceSecret: 'test-internal' },
    services: fakeServices,
  });
  const { server, url } = await listen(app);

  try {
    const health = await fetch(`${url}/health`);
    assert.equal((await health.json()).service, 'relief-core');

    const created = await fetch(`${url}/api/relief/requests`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-user-id': 'usr_1', 'x-user-role': 'CITIZEN' },
      body: JSON.stringify({ region: 'Delhi', assistanceType: 'BLANKETS', quantity: 2, description: 'cold' }),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).request.requestId, 'req_1');

    const summary = await fetch(`${url}/api/relief/inventory/summary/regional?region=Delhi`, {
      headers: { 'x-user-id': 'usr_1', 'x-user-role': 'ADMIN' },
    });
    assert.equal(summary.status, 200);

    const noSecret = await fetch(`${url}/internal/relief/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestId: 'req_1', ngoId: 'ngo_1', volunteerId: 'vol_1' }),
    });
    assert.equal(noSecret.status, 403);

    const ok = await fetch(`${url}/internal/relief/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-secret': 'test-internal' },
      body: JSON.stringify({ requestId: 'req_1', ngoId: 'ngo_1', volunteerId: 'vol_1' }),
    });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).assignment.assignmentId, 'asg_1');
  } finally {
    server.close();
  }
});
