import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.js';
import { haversineKm, regionFallback } from '../lib/geo.js';
import { createRequestSchema } from '../validators/reliefValidator.js';
import { createAssignmentService } from '../services/assignmentService.js';
import { createMatchingValidationService } from '../services/matchingValidationService.js';
import { createRequestService } from '../services/requestService.js';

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

test('assignment lifecycle releases reservation on cancel and fulfills stock on delivery', async () => {
  async function run(status, next, expected) {
    let seeded = { assignmentId: 'asg_1', requestId: 'req_1', ngoId: 'ngo_1', volunteerId: 'vol_1', category: 'BLANKETS', quantity: 2, status, events: [], dropoff: {} };
    const calls = [];
    const repositories = {
      assignments: { getById: async () => seeded, update: async (_id, patch) => { seeded = { ...seeded, ...patch }; return seeded; } },
      requests: { update: async () => ({}) },
    };
    const inventoryService = {
      release: async (...args) => { calls.push(['release', ...args]); return { ok: true }; },
      fulfill: async (...args) => { calls.push(['fulfill', ...args]); return { ok: true }; },
    };
    const service = createAssignmentService({
      config: {},
      repositories,
      publicS3: {},
      events: { publishNotification: async () => {} },
      logger: { info() {}, warn() {} },
      inventoryService,
    });
    await service.updateStatus('asg_1', next, { userId: 'vol_1', role: 'VOLUNTEER' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], expected);
    assert.equal(calls[0][1], 'ngo_1');
    assert.equal(calls[0][2], 'BLANKETS');
    assert.equal(calls[0][3], 2);
  }

  await run('ASSIGNED', 'CANCELLED', 'release');
  await run('IN_TRANSIT', 'DELIVERED', 'fulfill');
});

test('conditional reservation rejects insufficient stock atomically', async () => {
  const { createInventoryRepository } = await import('../repositories/inventoryRepository.js');
  let available = 1;
  const sent = [];
  const ddb = {
    send: async (cmd) => {
      sent.push(cmd.input);
      if (cmd.input.TableName === 'h') return {};
      const q = cmd.input.ExpressionAttributeValues[':q'];
      if (!String(cmd.input.ConditionExpression).includes('availableQuantity >= :q')) throw new Error('missing condition');
      if (available < q) { const err = new Error('conditional'); err.name='ConditionalCheckFailedException'; throw err; }
      available -= q;
      return { Attributes: { availableQuantity: available } };
    },
  };
  const repo = createInventoryRepository({ config: { tables: { inventory:'i', inventoryHistory:'h' } }, ddb });
  const results = await Promise.all([repo.reserve('ngo_1','FOOD',1), repo.reserve('ngo_1','FOOD',1)]);
  assert.equal(results.filter((r)=>r.ok).length, 1);
  assert.equal(results.filter((r)=>!r.ok && r.reason==='INSUFFICIENT_STOCK').length, 1);
  assert.match(sent[0].ConditionExpression, /availableQuantity >= :q/);
});

test('matching validation verifies NGO, stock, distance, eligibility, and volunteer availability', async () => {
  const request = { requestId: 'req_1', region: 'Delhi', assistanceType: 'BLANKETS', quantity: 2, status: 'PENDING_APPROVAL', latitude: 28.6139, longitude: 77.209 };
  const service = createMatchingValidationService({
    config: { isLocal: true },
    repositories: { inventory: { get: async () => ({ availableQuantity: 3 }) } },
    serviceClient: {
      getNgo: async () => ({ name: 'Warm Hands', verificationStatus: 'VERIFIED', latitude: 28.62, longitude: 77.21, coverageRadiusKm: 30 }),
      getVolunteers: async () => [{ volunteerId: 'vol_1' }],
    },
    logger: { info() {}, warn() {} },
  });
  const result = await service.validate(request, { ngoId: 'ngo_1', volunteerId: 'vol_1' });
  assert.equal(result.valid, true);
  for (const name of ['request_eligible','ngo_exists','ngo_verified','within_coverage','inventory_sufficient','volunteer_available']) {
    assert.ok(result.checks.find((c) => c.name === name)?.passed, name);
  }
});

test('scheduled checks emit low inventory and expired assignment alerts', async () => {
  const { createInventoryService } = await import('../services/inventoryService.js');
  const notifications = [];
  const inventoryService = createInventoryService({
    config: { lowInventoryThreshold: 5 },
    repositories: { inventory: { scanAll: async () => [{ ngoId:'ngo_1', category:'FOOD', region:'Delhi', availableQuantity:2 }, { ngoId:'ngo_2', category:'FOOD', region:'Delhi', availableQuantity:50 }] } },
    cache: { key:(x)=>x, get:async()=>null, set:async()=>{}, del:async()=>{} },
    serviceClient: {},
    logger: { info(){}, warn(){} },
    events: { publishNotification: async (e)=>notifications.push(e) },
  });
  const result = await inventoryService.checkLowInventory();
  assert.equal(result.alerts, 1);
  assert.equal(notifications[0].event, 'LOW_INVENTORY');
  assert.equal(notifications[0].recipientId, 'ngo_1');
  assert.match(notifications[0].eventId, /^LOW_INVENTORY:ngo_1:FOOD:/);
});

test('inventory upsert supports SET and ADD restock modes without dropping reservations', async () => {
  const { createInventoryService } = await import('../services/inventoryService.js');
  let stored = { ngoId: 'ngo_1', category: 'FOOD', region: 'Delhi', availableQuantity: 10, reservedQuantity: 2, createdAt: 'x' };
  const inventory = {
    get: async () => stored,
    put: async (item) => { stored = { ...stored, ...item }; return stored; },
    addHistory: async (h) => { stored.lastHistory = h; },
  };
  const service = createInventoryService({
    config: {},
    repositories: { inventory },
    cache: { key: (x) => x, get: async () => null, set: async () => {}, del: async () => {} },
    serviceClient: {},
    logger: { info() {}, warn() {} },
    events: {},
  });
  await service.upsert('ngo_1', { category: 'FOOD', availableQuantity: 5, mode: 'ADD' });
  assert.equal(stored.availableQuantity, 15);
  assert.equal(stored.reservedQuantity, 2);
  assert.equal(stored.lastHistory.mode, 'ADD');
  assert.equal(stored.lastHistory.quantity, 5);
  await service.upsert('ngo_1', { category: 'FOOD', availableQuantity: 7, mode: 'SET' });
  assert.equal(stored.availableQuantity, 7);
  assert.equal(stored.lastHistory.mode, 'SET');
});

test('request creation publishes REQUEST_SUBMITTED and AI analysis events', async () => {
  const eventsSent = [];
  let stored;
  const service = createRequestService({
    config: { isLocal: true },
    repositories: { requests: { put: async (r) => { stored = r; }, update: async () => ({}) } },
    publicS3: {},
    events: { publishNotification: async (e) => eventsSent.push(['notification', e]), publishAiAnalysis: async (e) => eventsSent.push(['ai', e]) },
    logger: { info() {}, warn() {} },
  });
  const created = await service.createRequest({ userId: 'usr_1', email: 'a@b.com' }, { region: 'Delhi', assistanceType: 'BLANKETS', quantity: 1, urgency: 'MEDIUM', description: 'Need blanket', latitude: 28.6, longitude: 77.2 });
  assert.equal(stored.requestId, created.requestId);
  assert.ok(eventsSent.find(([kind, e]) => kind === 'notification' && e.event === 'REQUEST_SUBMITTED'));
  assert.ok(eventsSent.find(([kind]) => kind === 'ai'));
});
