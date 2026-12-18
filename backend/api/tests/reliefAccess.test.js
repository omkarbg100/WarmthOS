import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.js';
import { signLocalJwt } from '../lib/jwt.js';
import { createRequestService } from '../modules/relief/services/requestService.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

test('relief request service scopes reads to owners, recommended NGOs, and eligible volunteers', async () => {
  const records = [
    {
      requestId: 'req_a',
      citizenId: 'usr_a',
      region: 'Delhi',
      status: 'PENDING_APPROVAL',
      aiRecommendation: { rankedNgoIds: ['ngo_1'] },
    },
    {
      requestId: 'req_b',
      citizenId: 'usr_b',
      region: 'Delhi',
      status: 'PENDING_APPROVAL',
      aiRecommendation: null,
    },
    {
      requestId: 'req_open',
      citizenId: 'usr_b',
      region: 'Delhi',
      status: 'OPEN_FOR_CLAIM',
      ngoId: 'ngo_2',
    },
    {
      requestId: 'req_assigned',
      citizenId: 'usr_b',
      region: 'Delhi',
      status: 'ASSIGNED',
      ngoId: 'ngo_2',
      volunteerId: 'vol_usr_v1',
    },
  ];
  const storedRecommendations = {
    req_b: [{ requestId: 'req_b', ngoId: 'ngo_2' }],
  };
  const requestStore = {
    async getById(requestId) {
      return structuredClone(records.find((request) => request.requestId === requestId) || null);
    },
    async queryByStatus(status) {
      return structuredClone(records.filter((request) => request.status === status));
    },
    async queryByRegionStatus(region, status) {
      return structuredClone(records.filter((request) => request.region === region && request.status === status));
    },
    async queryByCitizen(citizenId) {
      return structuredClone(records.filter((request) => request.citizenId === citizenId));
    },
  };
  const service = createRequestService({
    config: {},
    repositories: {
      requests: requestStore,
      recommendations: {
        async getByRequest(requestId) {
          return structuredClone(storedRecommendations[requestId] || []);
        },
      },
    },
    publicS3: {},
    events: {},
    locationClient: null,
    logger: { info() {}, warn() {}, error() {} },
  });

  const citizenA = { userId: 'usr_a', role: 'CITIZEN', ngoIds: [] };
  const citizenB = { userId: 'usr_b', role: 'CITIZEN', ngoIds: [] };
  const ngo1 = { userId: 'usr_ngo1', role: 'NGO', ngoIds: ['ngo_1'] };
  const ngo2 = { userId: 'usr_ngo2', role: 'NGO', ngoIds: ['ngo_2'] };
  const volunteer1 = { userId: 'usr_v1', role: 'VOLUNTEER', ngoIds: [] };
  const volunteer2 = { userId: 'usr_v2', role: 'VOLUNTEER', ngoIds: [] };
  const admin = { userId: 'usr_admin', role: 'ADMIN', ngoIds: [] };

  assert.equal((await service.getRequest('req_a', citizenA)).requestId, 'req_a');
  assert.equal((await service.getRequest('req_a', admin)).requestId, 'req_a');
  await assert.rejects(
    () => service.getRequest('req_b', citizenA),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );

  assert.equal((await service.getRequest('req_b', ngo2)).requestId, 'req_b');
  assert.equal((await service.getRequest('req_a', ngo1)).requestId, 'req_a');
  await assert.rejects(
    () => service.getRequest('req_b', ngo1),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  await assert.rejects(
    () => service.getRequest('req_a', ngo2),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );

  assert.equal((await service.getRequest('req_open', volunteer1)).requestId, 'req_open');
  assert.equal((await service.getRequest('req_assigned', volunteer1)).requestId, 'req_assigned');
  await assert.rejects(
    () => service.getRequest('req_assigned', volunteer2),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  await assert.rejects(
    () => service.getRequest('req_a', volunteer1),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );

  assert.deepEqual(
    (await service.listRequests(citizenA, { status: 'PENDING_APPROVAL' })).map((request) => request.requestId),
    ['req_a'],
  );
  assert.deepEqual(
    (await service.listRequests(ngo1, { status: 'PENDING_APPROVAL' })).map((request) => request.requestId),
    ['req_a'],
  );
  assert.deepEqual(
    (await service.listRequests(ngo2, { status: 'PENDING_APPROVAL' })).map((request) => request.requestId),
    ['req_b'],
  );
  assert.deepEqual(
    (await service.listRequests(ngo1, { status: 'OPEN_FOR_CLAIM' })).map((request) => request.requestId),
    [],
  );
  assert.deepEqual(
    new Set((await service.listRequests(admin, { status: 'PENDING_APPROVAL' })).map((request) => request.requestId)),
    new Set(['req_a', 'req_b']),
  );
});

test('relief HTTP routes enforce role and NGO scope for inventory, recommendations, and approvals', async () => {
  const config = {
    nodeEnv: 'test',
    appEnv: 'local',
    authMode: 'local',
    internalServiceSecret: 'test-internal',
    jwtSecret: 'test-jwt',
    jwtExpiresIn: '1h',
  };
  const calls = { approvals: [], upserts: [], regionalSummaries: 0 };
  const recommendationRows = [
    { requestId: 'req_1', ngoId: 'ngo_1' },
    { requestId: 'req_1', ngoId: 'ngo_2' },
  ];
  const { app } = createApp({
    config,
    authService: {
      async registerUser() {},
      async findNearbyNgos() { return []; },
    },
    reliefServices: {
      requestService: {
        async createRequest() {},
        async listRequests() { return []; },
      },
      inventoryService: {
        async regionalSummary() {
          calls.regionalSummaries += 1;
          return { items: [] };
        },
        async getNgoInventory(ngoId) {
          return [{ ngoId, category: 'BLANKETS', availableQuantity: 10, reservedQuantity: 0 }];
        },
        async upsert(ngoId, input, actorId) {
          calls.upserts.push({ ngoId, input, actorId });
          return { ngoId, ...input };
        },
      },
      recommendationService: {
        async listByRequest(requestId) {
          return recommendationRows.filter((row) => row.requestId === requestId);
        },
        async listByNgo(ngoId) {
          return [{ requestId: 'req_1', ngoId }];
        },
      },
      approvalService: {
        async approve(input) {
          calls.approvals.push(input);
          return { assignment: { assignmentId: 'asg_1' } };
        },
      },
      blanketRunService: {},
    },
    notificationService: {
      async list() { return []; },
      async markRead() { return {}; },
      async setPreferences() { return {}; },
    },
    adminService: {
      async overview() { return { totals: {} }; },
      async pendingNgos() { return []; },
    },
  });
  const { server, url } = await listen(app);
  const headersFor = async (user) => ({
    authorization: `Bearer ${await signLocalJwt(config, user)}`,
    'content-type': 'application/json',
  });
  const citizen = await headersFor({ userId: 'usr_citizen', role: 'CITIZEN', ngoIds: [] });
  const volunteer = await headersFor({ userId: 'usr_v1', role: 'VOLUNTEER', ngoIds: [] });
  const ngo1 = await headersFor({ userId: 'usr_ngo1', role: 'NGO', ngoIds: ['ngo_1'] });
  const ngo2 = await headersFor({ userId: 'usr_ngo2', role: 'NGO', ngoIds: ['ngo_2'] });
  const admin = await headersFor({ userId: 'usr_admin', role: 'ADMIN', ngoIds: [] });

  try {
    for (const headers of [citizen, volunteer]) {
      const response = await fetch(`${url}/api/relief/inventory/ngo_1`, { headers });
      assert.equal(response.status, 403);
      const summary = await fetch(`${url}/api/relief/inventory/summary/regional`, { headers });
      assert.equal(summary.status, 403);
      const upsert = await fetch(`${url}/api/relief/inventory/ngo_1`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ category: 'BLANKETS', availableQuantity: 10 }),
      });
      assert.equal(upsert.status, 403);
    }
    assert.equal(calls.upserts.length, 0);
    assert.equal(calls.regionalSummaries, 0);

    const otherInventory = await fetch(`${url}/api/relief/inventory/ngo_2`, { headers: ngo1 });
    assert.equal(otherInventory.status, 403);
    const otherUpsert = await fetch(`${url}/api/relief/inventory/ngo_2`, {
      method: 'POST',
      headers: ngo1,
      body: JSON.stringify({ category: 'BLANKETS', availableQuantity: 10 }),
    });
    assert.equal(otherUpsert.status, 403);
    assert.equal(calls.upserts.length, 0);

    const ownInventory = await fetch(`${url}/api/relief/inventory/ngo_1`, { headers: ngo1 });
    assert.equal(ownInventory.status, 200);
    const ownUpsert = await fetch(`${url}/api/relief/inventory/ngo_1`, {
      method: 'POST',
      headers: ngo1,
      body: JSON.stringify({ category: 'BLANKETS', availableQuantity: 10 }),
    });
    assert.equal(ownUpsert.status, 201);
    assert.deepEqual(calls.upserts[0], {
      ngoId: 'ngo_1',
      input: { category: 'BLANKETS', availableQuantity: 10, mode: 'SET' },
      actorId: 'usr_ngo1',
    });

    const adminInventory = await fetch(`${url}/api/relief/inventory/ngo_2`, { headers: admin });
    assert.equal(adminInventory.status, 200);
    const adminSummary = await fetch(`${url}/api/relief/inventory/summary/regional`, { headers: admin });
    assert.equal(adminSummary.status, 200);
    assert.equal(calls.regionalSummaries, 1);

    const citizenRecommendations = await fetch(`${url}/api/relief/recommendations?ngoId=ngo_1`, { headers: citizen });
    assert.equal(citizenRecommendations.status, 403);
    const otherRecommendations = await fetch(`${url}/api/relief/recommendations?ngoId=ngo_2`, { headers: ngo1 });
    assert.equal(otherRecommendations.status, 403);
    const ownRecommendations = await fetch(`${url}/api/relief/recommendations?ngoId=ngo_1`, { headers: ngo1 });
    assert.equal(ownRecommendations.status, 200);
    assert.equal((await ownRecommendations.json()).recommendations.length, 1);
    const defaultNgoRecommendations = await fetch(`${url}/api/relief/recommendations`, { headers: ngo1 });
    assert.equal(defaultNgoRecommendations.status, 200);
    assert.equal((await defaultNgoRecommendations.json()).recommendations[0].ngoId, 'ngo_1');

    const requestRecommendations = await fetch(`${url}/api/relief/recommendations?requestId=req_1`, { headers: ngo1 });
    assert.equal(requestRecommendations.status, 200);
    assert.deepEqual(
      (await requestRecommendations.json()).recommendations.map((row) => row.ngoId),
      ['ngo_1'],
    );
    const adminRecommendations = await fetch(`${url}/api/relief/recommendations?requestId=req_1`, { headers: admin });
    assert.equal(adminRecommendations.status, 200);
    assert.equal((await adminRecommendations.json()).recommendations.length, 2);
    const adminMissingScope = await fetch(`${url}/api/relief/recommendations`, { headers: admin });
    assert.equal(adminMissingScope.status, 400);

    const body = JSON.stringify({ requestId: 'req_1', ngoId: 'ngo_1', volunteerId: 'vol_1' });
    for (const headers of [citizen, volunteer]) {
      const response = await fetch(`${url}/api/relief/assignments`, { method: 'POST', headers, body });
      assert.equal(response.status, 403);
    }
    assert.equal(calls.approvals.length, 0);

    const wrongNgo = await fetch(`${url}/api/relief/assignments`, {
      method: 'POST',
      headers: ngo1,
      body: JSON.stringify({ requestId: 'req_1', ngoId: 'ngo_2', volunteerId: 'vol_1' }),
    });
    assert.equal(wrongNgo.status, 403);
    assert.equal(calls.approvals.length, 0);

    const approved = await fetch(`${url}/api/relief/assignments`, { method: 'POST', headers: ngo1, body });
    assert.equal(approved.status, 201);
    assert.deepEqual(calls.approvals[0], {
      requestId: 'req_1',
      ngoId: 'ngo_1',
      volunteerId: 'vol_1',
      actorId: 'usr_ngo1',
    });

    const adminApproved = await fetch(`${url}/api/relief/assignments`, {
      method: 'POST',
      headers: admin,
      body: JSON.stringify({ requestId: 'req_1', ngoId: 'ngo_2', volunteerId: 'vol_1' }),
    });
    assert.equal(adminApproved.status, 201);
    assert.equal(calls.approvals[1].actorId, 'usr_admin');

    const ngoOverview = await fetch(`${url}/api/admin/operations/overview`, { headers: ngo1 });
    assert.equal(ngoOverview.status, 403);
    const ngoPendingNgos = await fetch(`${url}/api/admin/ngos/pending`, { headers: ngo1 });
    assert.equal(ngoPendingNgos.status, 403);
    const adminOverview = await fetch(`${url}/api/admin/operations/overview`, { headers: admin });
    assert.equal(adminOverview.status, 200);
    const adminPendingNgos = await fetch(`${url}/api/admin/ngos/pending`, { headers: admin });
    assert.equal(adminPendingNgos.status, 200);
  } finally {
    server.close();
  }
});
