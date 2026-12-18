import test from 'node:test';
import assert from 'node:assert/strict';
import { jwtVerify } from 'jose';
import { createApp } from '../index.js';
import { signLocalJwt } from '../lib/jwt.js';
import { createAuthService } from '../modules/auth/services/authService.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

function buildAuthHarness() {
  const users = new Map();
  const ngos = new Map();
  const userRepo = {
    async getById(userId) { return users.has(userId) ? structuredClone(users.get(userId)) : null; },
    async getByEmail(email) {
      const found = [...users.values()].find((user) => user.email === email);
      return found ? structuredClone(found) : null;
    },
    async put(user) { users.set(user.userId, structuredClone(user)); return user; },
    async update(userId, patch) {
      const next = { ...users.get(userId), ...patch, updatedAt: new Date().toISOString() };
      users.set(userId, structuredClone(next));
      return structuredClone(next);
    },
  };
  const ngoRepo = {
    async getById(ngoId) { return ngos.has(ngoId) ? structuredClone(ngos.get(ngoId)) : null; },
    async put(ngo) { ngos.set(ngo.ngoId, structuredClone(ngo)); return ngo; },
    async update(ngoId, patch) {
      const next = { ...ngos.get(ngoId), ...patch, updatedAt: new Date().toISOString() };
      ngos.set(ngoId, structuredClone(next));
      return structuredClone(next);
    },
    async scanAll() { return [...ngos.values()].map((ngo) => structuredClone(ngo)); },
    async listByStatus(status) { return [...ngos.values()].filter((ngo) => ngo.verificationStatus === status).map((ngo) => structuredClone(ngo)); },
  };
  const config = createAppConfig();
  const service = createAuthService({
    config,
    repositories: { users: userRepo, ngos: ngoRepo, volunteers: {} },
    s3: {},
    publicS3: {},
    logger: { info() {}, warn() {}, error() {} },
  });
  return { config, service, users, ngos };
}

function createAppConfig() {
  return {
    serviceName: 'warmthos-api',
    port: 0,
    appEnv: 'local',
    isLocal: true,
    isProd: false,
    nodeEnv: 'test',
    corsOrigin: 'http://localhost:5173',
    awsRegion: 'us-east-1',
    awsEndpoint: 'http://localhost:4566',
    s3PublicEndpoint: 'http://localhost:4566',
    internalServiceSecret: 'test-internal',
    jwtSecret: 'test-jwt',
    jwtExpiresIn: '1h',
    jwtIssuer: 'warmthos-local',
    jwtAudience: 'warmthos-api',
    authMode: 'local',
    cognitoIssuer: '',
    aiServiceUrl: 'http://localhost:3003',
    presignExpiresSec: 60,
    cacheTtlSec: 60,
    cacheKeyPrefix: 'warmthos:',
    rateLimitWindowMs: 60000,
    rateLimitMax: 1000,
    locationPlaceIndex: '',
    locationRouteCalculator: '',
    lowInventoryThreshold: 5,
    lowInventoryAlertWindowMinutes: 360,
    unclaimedAssignmentMinutes: 30,
    liveBoardStaleMinutes: 15,
    expiredAssignmentAlertWindowMinutes: 60,
    pendingRequestSlaMinutes: 15,
    pendingRequestSlaAlertWindowMinutes: 60,
    processedEventTtlSec: 604800,
    eventRouting: {},
    tables: {},
    buckets: { ngoDocuments: 'warmthos-storage' },
    services: { ai: 'http://localhost:3003' },
  };
}

test('NGO registration returns a fresh linked-NGO session and exposes owned NGO status', async () => {
  const { config, service } = buildAuthHarness();
  const seenActors = [];
  const notificationService = { async list() { return []; }, async markRead() { return {}; }, async setPreferences() { return {}; } };
  const { app } = createApp({
    config,
    authService: service,
    reliefServices: {
      requestService: {},
      inventoryService: {},
      blanketRunService: { async getBoard(user) { seenActors.push(user); return { viewer: { role: user.role }, open: [] }; } },
    },
    notificationService,
    adminService: { async overview() { return {}; } },
  });
  const { server, url } = await listen(app);

  try {
    const registered = await fetch(`${url}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ngo@example.com', password: 'password123', name: 'NGO Owner', role: 'NGO', region: 'Delhi' }),
    });
    assert.equal(registered.status, 201);
    const originalSession = await registered.json();
    const originalToken = originalSession.token;
    assert.deepEqual(originalSession.user.ngoIds, []);

    const ngoResponse = await fetch(`${url}/api/auth/ngos`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${originalToken}` },
      body: JSON.stringify({ name: 'First Relief NGO', region: 'Delhi', latitude: 28.6139, longitude: 77.209, coverageRadiusKm: 25, categories: ['BLANKETS'] }),
    });
    assert.equal(ngoResponse.status, 201);
    const first = await ngoResponse.json();
    assert.ok(first.ngo.ngoId);
    assert.equal(first.ngo.verificationStatus, 'PENDING');
    assert.ok(first.user.ngoIds.includes(first.ngo.ngoId));
    assert.ok(first.token);
    const verifiedToken = await jwtVerify(first.token, new TextEncoder().encode(config.jwtSecret));
    assert.ok(verifiedToken.payload.ngoIds.includes(first.ngo.ngoId));

    const secondResponse = await fetch(`${url}/api/auth/ngos`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${originalToken}` },
      body: JSON.stringify({ name: 'Second Relief NGO', region: 'Delhi', latitude: 28.62, longitude: 77.21, coverageRadiusKm: 25, categories: ['FOOD'] }),
    });
    assert.equal(secondResponse.status, 201);
    const second = await secondResponse.json();

    const refreshed = await fetch(`${url}/api/auth/refresh`, {
      method: 'POST',
      headers: { authorization: `Bearer ${originalToken}` },
    });
    assert.equal(refreshed.status, 200);
    const refreshedBody = await refreshed.json();
    assert.deepEqual(new Set(refreshedBody.user.ngoIds), new Set([first.ngo.ngoId, second.ngo.ngoId]));
    const refreshedPayload = await jwtVerify(refreshedBody.token, new TextEncoder().encode(config.jwtSecret));
    assert.ok(refreshedPayload.payload.ngoIds.includes(second.ngo.ngoId));

    const board = await fetch(`${url}/api/relief/blanket-run`, {
      headers: { authorization: `Bearer ${originalToken}` },
    });
    assert.equal(board.status, 200);
    assert.deepEqual(new Set(seenActors[0].ngoIds), new Set([first.ngo.ngoId, second.ngo.ngoId]));

    await service.verifyNgo(first.ngo.ngoId, { status: 'VERIFIED' }, 'usr_admin');
    const mine = await fetch(`${url}/api/auth/me/ngos`, {
      headers: { authorization: `Bearer ${originalToken}` },
    });
    assert.equal(mine.status, 200);
    const mineBody = await mine.json();
    assert.equal(mineBody.ngos.length, 2);
    const verifiedNgo = mineBody.ngos.find((ngo) => ngo.ngoId === first.ngo.ngoId);
    assert.equal(verifiedNgo.verificationStatus, 'VERIFIED');
    assert.equal(verifiedNgo.name, 'First Relief NGO');
  } finally {
    server.close();
  }
});

test('NGO registry and profiles are restricted to admins and authorized NGO teams', async () => {
  const { config, service, users } = buildAuthHarness();
  const ownerA = await service.registerUser({ email: 'owner-a@example.com', password: 'password123', name: 'Owner A', role: 'NGO' });
  const ownerB = await service.registerUser({ email: 'owner-b@example.com', password: 'password123', name: 'Owner B', role: 'NGO' });
  const citizen = await service.registerUser({ email: 'citizen@example.com', password: 'password123', name: 'Citizen' });
  const ngoA = (await service.registerNgo(ownerA.user.userId, {
    name: 'NGO A', region: 'Delhi', latitude: 28.6139, longitude: 77.209, coverageRadiusKm: 25, categories: ['BLANKETS'],
  })).ngo;
  const ngoB = (await service.registerNgo(ownerB.user.userId, {
    name: 'NGO B', region: 'Delhi', latitude: 28.62, longitude: 77.21, coverageRadiusKm: 25, categories: ['FOOD'],
  })).ngo;

  const admin = {
    userId: 'usr_admin', email: 'admin@example.com', name: 'Admin', role: 'ADMIN',
    ngoIds: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  users.set(admin.userId, admin);
  const adminToken = await signLocalJwt(config, admin);

  const notificationService = { async list() { return []; }, async markRead() { return {}; }, async setPreferences() { return {}; } };
  const { app } = createApp({
    config,
    authService: service,
    reliefServices: {
      requestService: {},
      inventoryService: {},
      blanketRunService: { async getBoard(user) { return { viewer: { role: user.role }, open: [] }; } },
    },
    notificationService,
    adminService: { async overview() { return {}; } },
  });
  const { server, url } = await listen(app);

  try {
    const listByNgo = await fetch(`${url}/api/auth/ngos`, {
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    assert.equal(listByNgo.status, 403);

    const listByAdmin = await fetch(`${url}/api/auth/ngos`, {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(listByAdmin.status, 200);
    assert.deepEqual(new Set((await listByAdmin.json()).ngos.map((ngo) => ngo.ngoId)), new Set([ngoA.ngoId, ngoB.ngoId]));

    const ownProfile = await fetch(`${url}/api/auth/ngos/${ngoA.ngoId}`, {
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    assert.equal(ownProfile.status, 200);
    assert.equal((await ownProfile.json()).ngo.ngoId, ngoA.ngoId);

    const otherProfile = await fetch(`${url}/api/auth/ngos/${ngoB.ngoId}`, {
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    assert.equal(otherProfile.status, 403);

    const adminProfile = await fetch(`${url}/api/auth/ngos/${ngoB.ngoId}`, {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminProfile.status, 200);

    const citizenCreate = await fetch(`${url}/api/auth/ngos`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${citizen.token}` },
      body: JSON.stringify({ name: 'Citizen NGO', region: 'Delhi', latitude: 28.61, longitude: 77.2, coverageRadiusKm: 20, categories: ['FOOD'] }),
    });
    assert.equal(citizenCreate.status, 403);

    const citizenVolunteerProfile = await fetch(`${url}/api/auth/volunteers/profile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${citizen.token}` },
      body: JSON.stringify({ name: 'Citizen Volunteer', region: 'Delhi', latitude: 28.61, longitude: 77.2 }),
    });
    assert.equal(citizenVolunteerProfile.status, 403);
  } finally {
    server.close();
  }
});
