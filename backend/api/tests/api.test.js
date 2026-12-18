import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.js';
import { signLocalJwt } from '../lib/jwt.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { haversineKm } from '../lib/geo.js';
import { registerSchema } from '../modules/auth/validators/authValidator.js';
import { createRequestSchema } from '../modules/relief/validators/reliefValidator.js';
import { createNotificationService } from '../modules/notifications/services/notificationService.js';
import { createAdminService } from '../modules/admin/services/adminService.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

function testConfig() {
  return { nodeEnv: 'test', appEnv: 'local', authMode: 'local', internalServiceSecret: 'test-internal', jwtSecret: 'test-jwt', jwtExpiresIn: '1h' };
}

async function authHeaders(user, config = testConfig()) {
  return { authorization: `Bearer ${await signLocalJwt(config, user)}` };
}

test('password hashing, geo helpers, and public registration schema', () => {
  const stored = hashPassword('s3cret-pass');
  assert.equal(verifyPassword('s3cret-pass', stored), true);
  assert.equal(verifyPassword('wrong', stored), false);
  assert.equal(verifyPassword('x', undefined), false);

  const distance = haversineKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 });
  assert.ok(distance > 110 && distance < 112);
  assert.equal(haversineKm({}, {}), null);

  assert.equal(registerSchema.safeParse({ email: 'bad', password: 'x' }).success, false);
  assert.equal(registerSchema.safeParse({ email: 'a@b.com', password: '12345678', name: 'A', role: 'ADMIN' }).success, false);
  assert.equal(registerSchema.safeParse({ email: 'a@b.com', password: '12345678', name: 'A' }).data.role, 'CITIZEN');
  assert.equal(createRequestSchema.safeParse({ region: 'Delhi', assistanceType: 'BLANKETS', quantity: 0, description: 'x' }).success, false);
});

test('unified API health, register, JWT identity, header stripping, and internal secret', async () => {
  const config = testConfig();
  const authService = {
    async registerUser(input) {
      return { user: { userId: 'usr_1', email: input.email, role: input.role }, token: 'tok' };
    },
    async getProfile(userId) {
      return { userId, email: 'a@b.com', role: 'CITIZEN' };
    },
    async findNearbyNgos() {
      return [{ ngoId: 'ngo_1', distanceKm: 1.2 }];
    },
  };
  const reliefServices = {
    requestService: { async createRequest() {}, async listRequests() { return []; } },
    inventoryService: { async regionalSummary() { return {}; } },
  };
  const notificationService = { async list() { return []; }, async markRead() { return {}; }, async setPreferences() { return {}; } };
  const adminService = { async overview() { return {}; } };
  const { app } = createApp({ config, authService, reliefServices, notificationService, adminService });
  const { server, url } = await listen(app);

  try {
    const health = await fetch(`${url}/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).service, 'warmthos-api');

    const services = await fetch(`${url}/api/health/services`);
    assert.equal((await services.json()).services.auth, 'in-process');

    const reg = await fetch(`${url}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com', password: '12345678', name: 'A' }),
    });
    assert.equal(reg.status, 201);
    assert.equal((await reg.json()).token, 'tok');

    const noToken = await fetch(`${url}/api/auth/me`);
    assert.equal(noToken.status, 401);

    const spoofed = await fetch(`${url}/api/auth/me`, { headers: { 'x-user-id': 'spoofed' } });
    assert.equal(spoofed.status, 401);

    const authenticated = await fetch(`${url}/api/auth/me`, {
      headers: { ...(await authHeaders({ userId: 'usr_1', role: 'CITIZEN' }, config)), 'x-user-id': 'spoofed' },
    });
    assert.equal(authenticated.status, 200);
    assert.equal((await authenticated.json()).user.userId, 'usr_1');

    const noSecret = await fetch(`${url}/internal/auth/ngos/nearby?latitude=1&longitude=2`);
    assert.equal(noSecret.status, 403);

    const withSecret = await fetch(`${url}/internal/auth/ngos/nearby?latitude=1&longitude=2`, {
      headers: { 'x-internal-secret': 'test-internal' },
    });
    assert.equal(withSecret.status, 200);
    assert.equal((await withSecret.json()).ngos.length, 1);
  } finally {
    server.close();
  }
});

test('admin system health requires admin and reports a failed configured AI probe as unreachable', async () => {
  const config = {
    ...testConfig(),
    serviceName: 'warmthos-api',
    appEnv: 'local',
    aiServiceUrl: 'http://ai-down.invalid',
    tables: { users: 'warmthos-users-table' },
    buckets: { ngoDocuments: 'warmthos-storage-bucket' },
  };
  const authService = { async listNgos() { return []; } };
  const reliefServices = { requestService: {}, inventoryService: {} };
  const notificationService = { async list() { return []; } };
  const adminService = { async overview() { return {}; } };
  const { app } = createApp({ config, authService, reliefServices, notificationService, adminService });
  const { server, url } = await listen(app);
  const originalFetch = globalThis.fetch;
  let healthUrl = null;

  try {
    globalThis.fetch = (input, init) => {
      if (healthUrl && String(input).startsWith(healthUrl)) return originalFetch(input, init);
      return Promise.reject(new TypeError('fetch failed'));
    };
    healthUrl = url;

    const anonymous = await fetch(`${url}/api/admin/system/health`);
    assert.equal(anonymous.status, 401);

    const ngo = await fetch(`${url}/api/admin/system/health`, {
      headers: await authHeaders({ userId: 'usr_ngo', role: 'NGO' }, config),
    });
    assert.equal(ngo.status, 403);

    const admin = await fetch(`${url}/api/admin/system/health`, {
      headers: await authHeaders({ userId: 'usr_admin', role: 'ADMIN' }, config),
    });
    assert.equal(admin.status, 200);
    const body = await admin.json();
    assert.equal(body.api.status, 'UP');
    assert.equal(body.api.authMode, 'local');
    assert.equal(body.services.auth, 'in-process');
    assert.deepEqual(body.tables, ['users']);
    assert.deepEqual(body.buckets, ['ngoDocuments']);
    assert.equal(body.ai.configured, true);
    assert.equal(body.ai.reachable, false);
    assert.equal(body.ai.status, 'unreachable');
    assert.equal(body.ai.error, 'fetch failed');
    const serialized = JSON.stringify(body);
    assert.equal(serialized.includes('test-jwt'), false);
    assert.equal(serialized.includes('test-internal'), false);
    assert.equal(serialized.includes('warmthos-users-table'), false);
    assert.equal(serialized.includes('warmthos-storage-bucket'), false);
  } finally {
    globalThis.fetch = originalFetch;
    server.close();
  }
});

test('unified API rate limits /api requests in memory', async () => {
  const config = { ...testConfig(), rateLimitWindowMs: 60000, rateLimitMax: 2 };
  const { app } = createApp({ config });
  const { server, url } = await listen(app);

  try {
    const first = await fetch(`${url}/api/health/services`);
    assert.equal(first.status, 200);
    const second = await fetch(`${url}/api/health/services`);
    assert.equal(second.status, 200);
    const third = await fetch(`${url}/api/health/services`);
    assert.equal(third.status, 429);
    assert.equal((await third.json()).error.code, 'RATE_LIMITED');
  } finally {
    server.close();
  }
});

test('relief routes create requests and enforce internal secret', async () => {
  const config = testConfig();
  const authService = { async registerUser() {}, async getProfile() {}, async findNearbyNgos() { return []; } };
  const reliefServices = {
    requestService: {
      async createRequest(user, input) {
        return { requestId: 'req_1', citizenId: user.userId, ...input, status: 'SUBMITTED' };
      },
      async listRequests() { return []; },
    },
    inventoryService: { async regionalSummary() { return {}; } },
    approvalService: { async approve() { return { assignment: { assignmentId: 'asg_1' } }; } },
  };
  const notificationService = { async list() { return []; } };
  const adminService = { async overview() { return {}; } };
  const { app } = createApp({ config, authService, reliefServices, notificationService, adminService });
  const { server, url } = await listen(app);

  try {
    const created = await fetch(`${url}/api/relief/requests`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await authHeaders({ userId: 'usr_1', role: 'CITIZEN' }, config)) },
      body: JSON.stringify({ region: 'Delhi', assistanceType: 'BLANKETS', quantity: 2, description: 'cold' }),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).request.requestId, 'req_1');

    const noSecret = await fetch(`${url}/internal/relief/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestId: 'req_1', ngoId: 'ngo_1', volunteerId: 'vol_1' }),
    });
    assert.equal(noSecret.status, 403);

    const approved = await fetch(`${url}/internal/relief/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-secret': 'test-internal' },
      body: JSON.stringify({ requestId: 'req_1', ngoId: 'ngo_1', volunteerId: 'vol_1' }),
    });
    assert.equal(approved.status, 200);
    assert.equal((await approved.json()).assignment.assignmentId, 'asg_1');
  } finally {
    server.close();
  }
});

test('in-process notifications are idempotent and preferences filter delivery', async () => {
  const created = [];
  const claimed = new Set();
  const notificationRepo = {
    getPreferences: async () => ({ inApp: true }),
    create: async (item) => { const record = { ...item, notificationId: 'ntf_1', read: false }; created.push(record); return record; },
    listForRecipient: async () => created,
    markRead: async (recipientId, notificationId) => ({ recipientId, notificationId, read: true }),
    setPreferences: async (_userId, prefs) => prefs,
  };
  const idempotencyRepo = { claim: async (key) => !claimed.has(key) && Boolean(claimed.add(key)), release: async () => {} };
  const logger = { info() {}, warn() {}, error() {} };
  const service = createNotificationService({ config: { eventRouting: {} }, notificationRepo, idempotencyRepo, logger });

  assert.equal(await service.handleMessage({ eventId: 'evt_1', event: 'REQUEST_SUBMITTED', recipientId: 'usr_1' }, 'm1'), 'OK');
  assert.equal(await service.handleMessage({ eventId: 'evt_1', event: 'REQUEST_SUBMITTED', recipientId: 'usr_1' }, 'm2'), 'DUPLICATE');
  assert.equal(created.length, 1);
  assert.equal(created[0].channel, 'IN_APP');
  assert.deepEqual(await service.setPreferences('usr_1', { inApp: false, admin: true }), { inApp: false });
});

test('admin approval uses in-process relief services without step functions', async () => {
  const approved = [];
  const logs = [];
  const notifications = [];
  const service = createAdminService({
    config: { buckets: { auditReports: 'warmthos-storage', ngoDocuments: 'warmthos-storage' }, presignExpiresSec: 60 },
    auditRepo: { list: async () => [], log: async (entry) => { logs.push(entry); return entry; } },
    s3: { send: async () => ({}) },
    publicS3: { send: async () => ({}) },
    events: { publishNotification: async (event) => { notifications.push(event); return true; } },
    logger: { info() {}, warn() {}, error() {} },
    authService: { getNgo: async () => ({}), listNgos: async () => [], verifyNgo: async () => ({}) },
    reliefServices: {
      requestService: { listByStatus: async () => [] },
      recommendationService: { listByRequest: async () => [{ ngoId: 'ngo_1' }] },
      approvalService: { approve: async (input) => { approved.push(input); return { assignment: { assignmentId: 'asg_1' } }; } },
      inventoryService: { regionalSummary: async () => ({ totals: {}, items: [] }) },
    },
  });

  const result = await service.approve(
    { requestId: 'req_1', ngoId: 'ngo_1', volunteerId: 'vol_1' },
    { userId: 'admin_1', role: 'ADMIN', ngoIds: [] },
  );
  assert.equal(result.assignment.assignmentId, 'asg_1');
  assert.equal(approved.length, 1);
  assert.equal(approved[0].ngoId, 'ngo_1');
  assert.equal(logs[0].action, 'REQUEST_APPROVED');
  assert.deepEqual(notifications, []);
});
