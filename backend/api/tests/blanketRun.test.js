import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.js';
import { signLocalJwt } from '../lib/jwt.js';
import { createBlanketRunService } from '../modules/relief/services/blanketRunService.js';
import { createAssignmentService } from '../modules/relief/services/assignmentService.js';
import { createApprovalService } from '../modules/relief/services/approvalService.js';

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

function createRequestStore(initial = []) {
  const items = new Map(initial.map((request) => [request.requestId, structuredClone(request)]));
  return {
    items,
    async getById(requestId) {
      return items.has(requestId) ? structuredClone(items.get(requestId)) : null;
    },
    async put(request) {
      items.set(request.requestId, structuredClone(request));
      return request;
    },
    async update(requestId, patch) {
      const current = items.get(requestId);
      if (!current) return null;
      const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
      items.set(requestId, next);
      return structuredClone(next);
    },
    async queryByStatus(status) {
      return [...items.values()]
        .filter((request) => request.status === status)
        .map((request) => structuredClone(request));
    },
    async transition(requestId, opts = {}) {
      const current = items.get(requestId);
      if (!current) return { ok: false, item: null };
      const from = Array.isArray(opts.from) ? opts.from : [opts.from].filter(Boolean);
      if (from.length && !from.includes(current.status)) return { ok: false, item: null };
      if ((opts.absent || []).some((key) => current[key] !== undefined)) return { ok: false, item: null };
      if (Object.entries(opts.match || {}).some(([key, value]) => current[key] !== value)) {
        return { ok: false, item: null };
      }
      const next = { ...current };
      for (const [key, value] of Object.entries(opts.set || {})) {
        if (key !== 'status' && value !== undefined) next[key] = value;
      }
      for (const key of opts.remove || []) delete next[key];
      next.status = opts.to;
      next.updatedAt = new Date().toISOString();
      items.set(requestId, next);
      return { ok: true, item: structuredClone(next) };
    },
  };
}

function buildService({
  requests,
  assignments = {},
  recommendations = {},
  inventoryService = {},
  volunteerRepo = { getById: async () => null },
  serviceClient = {},
  matching = { validate: async () => ({ valid: true, checks: [] }) },
  assignmentService = { claim: async () => ({ assignmentId: 'asg_default' }) },
  config = { liveBoardStaleMinutes: 15, unclaimedAssignmentMinutes: 30, lowInventoryThreshold: 5 },
  events = { publishNotification: async () => true },
  auditRepo = { log: async () => ({}) },
}) {
  const baseAssignments = {
    queryByStatus: async () => [],
    getById: async () => null,
    ...assignments,
  };
  const baseRecommendations = {
    getByRequest: async () => [],
    ...recommendations,
  };
  const baseInventory = {
    regionalSummary: async () => ({ items: [] }),
    getItem: async () => null,
    reserve: async () => ({ ok: true }),
    release: async () => ({ ok: true }),
    ...inventoryService,
  };
  const baseClient = {
    async getNgo(ngoId) {
      const err = new Error(`NGO ${ngoId} not found`);
      err.status = 404;
      err.code = 'NGO_NOT_FOUND';
      throw err;
    },
    getNearbyNgos: async () => [],
    getVolunteers: async () => [],
    ...serviceClient,
  };
  return createBlanketRunService({
    config,
    repositories: {
      requests,
      assignments: baseAssignments,
      recommendations: baseRecommendations,
    },
    volunteers: volunteerRepo,
    serviceClient: baseClient,
    matching,
    inventoryService: baseInventory,
    assignmentService,
    events,
    auditRepo,
    logger: { info() {}, warn() {}, error() {} },
  });
}

const verifiedNgo = {
  ngoId: 'ngo_1',
  name: 'Helping Hands',
  region: 'Delhi',
  latitude: 28.6139,
  longitude: 77.209,
  verificationStatus: 'VERIFIED',
};

function openActor(extra = {}) {
  return { userId: 'usr_ngo', role: 'NGO', ngoIds: ['ngo_1'], ...extra };
}

test('blanket run board enforces roles and exposes only safe, scoped operational data', async () => {
  const now = Date.now();
  const old = new Date(now - 40 * 60_000).toISOString();
  const stale = new Date(now - 20 * 60_000).toISOString();
  const recent = new Date(now - 60_000).toISOString();
  const progress = new Date(now - 5 * 60_000).toISOString();

  const requestRecords = [
    {
      requestId: 'req_open_delhi',
      citizenId: 'citizen_secret_id',
      citizenName: 'Citizen Secret',
      citizenEmail: 'secret@example.com',
      contactPhone: '9999999999',
      region: 'Delhi',
      assistanceType: 'BLANKETS',
      quantity: 12,
      urgency: 'HIGH',
      priorityScore: 90,
      description: 'private description',
      photos: [{ key: 'private-photo' }],
      aiRecommendation: { rankedNgoIds: ['ngo_1'], raw: 'raw-ai-secret' },
      latitude: 28.6139,
      longitude: 77.209,
      status: 'OPEN_FOR_CLAIM',
      ngoId: 'ngo_1',
      openToken: 'open_secret_token',
      openedBy: 'usr_admin',
      openedAt: stale,
      updatedAt: stale,
    },
    {
      requestId: 'req_open_mumbai',
      citizenId: 'citizen_mumbai',
      region: 'Mumbai',
      assistanceType: 'BLANKETS',
      quantity: 4,
      urgency: 'LOW',
      priorityScore: 40,
      status: 'OPEN_FOR_CLAIM',
      ngoId: 'ngo_other',
      openToken: 'mumbai_token',
      openedAt: recent,
      updatedAt: recent,
    },
    {
      requestId: 'req_pending_delhi_1',
      citizenId: 'pending_citizen',
      region: 'Delhi',
      assistanceType: 'BLANKETS',
      quantity: 8,
      status: 'PENDING_APPROVAL',
      createdAt: stale,
      updatedAt: stale,
    },
    {
      requestId: 'req_pending_delhi_2',
      citizenId: 'pending_citizen',
      region: 'Delhi',
      assistanceType: 'BLANKETS',
      quantity: 4,
      status: 'PENDING_APPROVAL',
      createdAt: stale,
      updatedAt: recent,
    },
    {
      requestId: 'req_pending_food',
      citizenId: 'pending_citizen',
      region: 'Delhi',
      assistanceType: 'FOOD',
      quantity: 7,
      status: 'PENDING_APPROVAL',
      createdAt: recent,
      updatedAt: recent,
    },
    {
      requestId: 'req_pending_mumbai',
      citizenId: 'pending_citizen',
      region: 'Mumbai',
      assistanceType: 'BLANKETS',
      quantity: 3,
      status: 'PENDING_APPROVAL',
      createdAt: recent,
      updatedAt: recent,
    },
    {
      requestId: 'req_active_delhi',
      citizenId: 'active_citizen_secret',
      citizenName: 'Active Citizen',
      contactPhone: '8888888888',
      region: 'Delhi',
      assistanceType: 'BLANKETS',
      quantity: 5,
      urgency: 'CRITICAL',
      description: 'active private',
      latitude: 28.6139,
      longitude: 77.209,
      status: 'ASSIGNED',
    },
    {
      requestId: 'req_active_fresh',
      citizenId: 'fresh_citizen',
      region: 'Delhi',
      assistanceType: 'BLANKETS',
      quantity: 2,
      urgency: 'MEDIUM',
      latitude: 28.62,
      longitude: 77.22,
      status: 'ASSIGNED',
    },
    {
      requestId: 'req_active_mumbai',
      citizenId: 'mumbai_citizen',
      region: 'Mumbai',
      assistanceType: 'BLANKETS',
      quantity: 1,
      urgency: 'LOW',
      latitude: 19.076,
      longitude: 72.8777,
      status: 'ASSIGNED',
    },
  ];
  const requests = createRequestStore(requestRecords);
  requests.transition = async () => ({ ok: false, item: null });

  const assignmentsByStatus = {
    ASSIGNED: [
      {
        assignmentId: 'asg_stalled',
        requestId: 'req_active_delhi',
        ngoId: 'ngo_1',
        volunteerId: 'vol_usr_vol1',
        volunteerName: 'Vol One',
        category: 'BLANKETS',
        quantity: 5,
        status: 'ASSIGNED',
        pickup: { name: 'Helping Hands', latitude: 28.6139, longitude: 77.209 },
        dropoff: { name: 'Delhi', latitude: 28.72, longitude: 77.31 },
        events: [{ status: 'ASSIGNED', at: old }],
        createdAt: old,
        updatedAt: recent,
      },
      {
        assignmentId: 'asg_mumbai',
        requestId: 'req_active_mumbai',
        ngoId: 'ngo_other',
        volunteerId: 'vol_usr_vol4',
        volunteerName: 'Mumbai Volunteer',
        category: 'BLANKETS',
        quantity: 1,
        status: 'ASSIGNED',
        pickup: { name: 'Mumbai NGO' },
        dropoff: { name: 'Mumbai' },
        events: [{ status: 'ASSIGNED', at: recent }],
        createdAt: recent,
        updatedAt: recent,
      },
    ],
    PICKED_UP: [
      {
        assignmentId: 'asg_fresh',
        requestId: 'req_active_fresh',
        ngoId: 'ngo_1',
        volunteerId: 'vol_usr_vol3',
        volunteerName: 'Fresh Volunteer',
        category: 'BLANKETS',
        quantity: 2,
        status: 'PICKED_UP',
        pickup: { name: 'Helping Hands' },
        dropoff: { name: 'Delhi' },
        events: [{ status: 'ASSIGNED', at: old }, { status: 'PICKED_UP', at: progress }],
        createdAt: old,
        updatedAt: old,
      },
    ],
    IN_TRANSIT: [],
  };
  const assignments = {
    queryByStatus: async (status) => structuredClone(assignmentsByStatus[status] || []),
  };

  const inventoryItems = [
    { ngoId: 'ngo_1', region: 'Delhi', category: 'BLANKETS', availableQuantity: 5, reservedQuantity: 12, updatedAt: old },
    { ngoId: 'ngo_2', region: 'Delhi', category: 'BLANKETS', availableQuantity: 10, reservedQuantity: 0, updatedAt: recent },
    { ngoId: 'ngo_1', region: 'Delhi', category: 'FOOD', availableQuantity: 20, reservedQuantity: 0, updatedAt: recent },
    { ngoId: 'ngo_4', region: 'Mumbai', category: 'BLANKETS', availableQuantity: 50, reservedQuantity: 0, updatedAt: recent },
  ];
  const backupStock = {
    'ngo_2|BLANKETS': { ngoId: 'ngo_2', category: 'BLANKETS', availableQuantity: 1 },
    'ngo_3|BLANKETS': { ngoId: 'ngo_3', category: 'BLANKETS', availableQuantity: 10 },
  };

  const ngos = {
    ngo_1: { ...verifiedNgo },
    ngo_2: { ngoId: 'ngo_2', name: 'Near Empty', region: 'Delhi', verificationStatus: 'VERIFIED', latitude: 28.62, longitude: 77.22 },
    ngo_3: { ngoId: 'ngo_3', name: 'Stocked Backup', region: 'Delhi', verificationStatus: 'VERIFIED', latitude: 28.7, longitude: 77.3 },
    ngo_4: { ngoId: 'ngo_4', name: 'Mumbai NGO', region: 'Mumbai', verificationStatus: 'VERIFIED', latitude: 19.076, longitude: 72.8777 },
    ngo_other: { ngoId: 'ngo_other', name: 'Other NGO', region: 'Mumbai', verificationStatus: 'VERIFIED', latitude: 19.076, longitude: 72.8777 },
    ngo_pending: { ngoId: 'ngo_pending', name: 'Pending NGO', region: 'Delhi', verificationStatus: 'PENDING', latitude: 28.6139, longitude: 77.209 },
  };
  const profiles = new Map([
    ['vol_usr_vol1', { volunteerId: 'vol_usr_vol1', userId: 'usr_vol1', name: 'Vol One', region: 'Delhi', availability: 'AVAILABLE' }],
    ['vol_usr_vol2', { volunteerId: 'vol_usr_vol2', userId: 'usr_vol2', name: 'Close Volunteer', region: 'Delhi', latitude: 28.65, longitude: 77.25, availability: 'AVAILABLE' }],
    ['vol_usr_vol3', { volunteerId: 'vol_usr_vol3', userId: 'usr_vol3', name: 'Fresh Volunteer', region: 'Delhi', availability: 'AVAILABLE' }],
    ['vol_usr_vol4', { volunteerId: 'vol_usr_vol4', userId: 'usr_vol4', name: 'Mumbai Volunteer', region: 'Mumbai', availability: 'AVAILABLE' }],
  ]);
  const service = buildService({
    requests,
    assignments,
    inventoryService: {
      regionalSummary: async () => ({ items: inventoryItems }),
      getItem: async (ngoId, category) => backupStock[`${ngoId}|${category}`] || null,
      reserve: async () => {
        throw new Error('Board must not reserve stock');
      },
      release: async () => {
        throw new Error('Board must not release stock');
      },
    },
    volunteerRepo: { getById: async (volunteerId) => profiles.get(volunteerId) || null },
    serviceClient: {
      async getNgo(ngoId) {
        if (!ngos[ngoId]) throw new Error('not found');
        return ngos[ngoId];
      },
      async getNearbyNgos() {
        return [
          { ...ngos.ngo_1, distanceKm: 0.2 },
          { ...ngos.ngo_2, distanceKm: 0.5 },
          { ...ngos.ngo_3, distanceKm: 6 },
        ];
      },
      async getVolunteers(region, availability) {
        return [...profiles.values()].filter((profile) => (
          profile.region === region && profile.availability === availability
        ));
      },
    },
  });

  await assert.rejects(
    () => service.getBoard({ userId: 'usr_citizen', role: 'CITIZEN' }),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  await assert.rejects(
    () => service.getBoard({ userId: 'usr_ngo', role: 'NGO', ngoIds: [] }),
    (err) => err.status === 403 && err.code === 'NGO_NOT_VERIFIED',
  );
  await assert.rejects(
    () => service.getBoard({ userId: 'usr_pending', role: 'NGO', ngoIds: ['ngo_pending'] }),
    (err) => err.status === 403 && err.code === 'NGO_NOT_VERIFIED',
  );

  const board = await service.getBoard({ userId: 'usr_admin', role: 'ADMIN' });
  assert.equal(board.generatedAt.slice(0, 4), String(new Date().getFullYear()));
  assert.deepEqual(board.filters, { region: 'all', category: 'all' });
  assert.deepEqual(board.thresholds, { boardStaleMinutes: 15, assignmentAtRiskMinutes: 30 });
  assert.deepEqual(board.viewer, { role: 'ADMIN', canClaim: false, claimBlockedReason: null });

  assert.equal(board.openNeeds.length, 2);
  assert.deepEqual(board.openNeeds.map((item) => item.requestId), ['req_open_delhi', 'req_open_mumbai']);
  assert.equal(board.openNeeds[0].ngo.name, 'Helping Hands');
  assert.equal(board.openNeeds[0].priorityScore, 90);
  assert.equal(board.openNeeds[0].canWithdraw, true);
  assert.equal(board.openNeeds[0].stale, true);
  assert.equal(board.openNeeds[0].canClaim, false);

  const delhiStock = board.stock.find((item) => item.region === 'Delhi' && item.category === 'BLANKETS');
  assert.deepEqual(
    {
      available: delhiStock.available,
      reserved: delhiStock.reserved,
      ngoCount: delhiStock.ngoCount,
      lowStock: delhiStock.lowStock,
      stale: delhiStock.stale,
    },
    { available: 15, reserved: 12, ngoCount: 2, lowStock: false, stale: false },
  );

  const delhiDemand = board.pendingDemand.find((item) => item.region === 'Delhi' && item.category === 'BLANKETS');
  assert.equal(delhiDemand.pendingCount, 2);
  assert.equal(delhiDemand.requestedQuantity, 12);
  assert.equal(delhiDemand.stale, false);
  assert.equal(board.pendingDemand.find((item) => item.region === 'Delhi' && item.category === 'FOOD').pendingCount, 1);
  assert.equal(board.pendingDemand.some((item) => item.region === 'Mumbai'), true);

  assert.equal(board.claimedPickups.length, 3);
  const stalled = board.claimedPickups.find((item) => item.assignmentId === 'asg_stalled');
  assert.equal(stalled.atRisk, true);
  assert.equal(stalled.stale, true);
  assert.ok(stalled.stalledMinutes >= 39);
  assert.equal(stalled.lastProgressAt, old);
  assert.equal(stalled.backup.suggestedVolunteer.name, 'Close Volunteer');
  assert.equal(stalled.backup.suggestedVolunteer.region, 'Delhi');
  assert.ok(stalled.backup.suggestedVolunteer.distanceKm > 0);
  assert.equal(stalled.backup.suggestedNgo.ngoId, 'ngo_3');
  assert.equal(stalled.backup.suggestedNgo.name, 'Stocked Backup');
  assert.equal(stalled.backup.suggestedNgo.availableQuantity, 10);
  assert.equal(stalled.backup.suggestedNgo.distanceKm, 6);
  const fresh = board.claimedPickups.find((item) => item.assignmentId === 'asg_fresh');
  assert.equal(fresh.atRisk, false);
  assert.equal(fresh.backup, null);
  assert.ok(fresh.stalledMinutes >= 4 && fresh.stalledMinutes < 10);
  assert.equal(board.summary.atRiskPickups, 1);
  assert.equal(board.summary.openNeeds, 2);
  assert.equal(board.summary.pendingNeeds, 4);
  assert.equal(board.summary.activePickups, 3);

  const forbiddenKeys = new Set([
    'citizenId', 'citizenName', 'citizenEmail', 'contactPhone', 'description', 'photos',
    'aiRecommendation', 'openToken', 'openedBy', 'latitude', 'longitude', 'dropoff', 'ngoIds',
  ]);
  const keys = new Set();
  const walk = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
    } else if (value && typeof value === 'object') {
      for (const [key, nested] of Object.entries(value)) {
        keys.add(key);
        walk(nested);
      }
    }
  };
  walk(board);
  for (const key of forbiddenKeys) assert.equal(keys.has(key), false, `board leaked key ${key}`);
  const text = JSON.stringify(board);
  for (const secret of [
    'citizen_secret_id', 'Citizen Secret', 'secret@example.com', '9999999999',
    'private description', 'raw-ai-secret', 'open_secret_token', 'active_citizen_secret',
    'Active Citizen', '8888888888', 'active private',
  ]) {
    assert.equal(text.includes(secret), false, `board leaked secret ${secret}`);
  }

  const filtered = await service.getBoard({ userId: 'usr_admin', role: 'ADMIN' }, { region: 'Delhi', category: 'BLANKETS' });
  assert.deepEqual(filtered.filters, { region: 'Delhi', category: 'BLANKETS' });
  assert.equal(filtered.stock.length, 1);
  assert.equal(filtered.stock[0].category, 'BLANKETS');
  assert.equal(filtered.stock[0].region, 'Delhi');
  assert.deepEqual(filtered.openNeeds.map((item) => item.requestId), ['req_open_delhi']);
  assert.equal(filtered.pendingDemand.length, 1);
  assert.equal(filtered.pendingDemand[0].category, 'BLANKETS');
  assert.equal(filtered.pendingDemand[0].pendingCount, 2);
  assert.equal(filtered.claimedPickups.length, 2);
  assert.equal(filtered.claimedPickups.some((item) => item.assignmentId === 'asg_mumbai'), false);
  assert.equal(filtered.summary.stockAvailable, 15);
  assert.equal(filtered.summary.openNeeds, 1);
  assert.equal(filtered.summary.activePickups, 2);
  assert.equal(filtered.summary.atRiskPickups, 1);

  const ngoBoard = await service.getBoard({ userId: 'usr_ngo', role: 'NGO', ngoIds: ['ngo_1'] });
  assert.deepEqual(ngoBoard.viewer, { role: 'NGO', canClaim: false, claimBlockedReason: null });
  assert.equal(ngoBoard.openNeeds.find((item) => item.requestId === 'req_open_delhi').canWithdraw, true);
  assert.equal(ngoBoard.openNeeds.find((item) => item.requestId === 'req_open_mumbai').canWithdraw, false);

  const volunteerBoard = await service.getBoard({ userId: 'usr_vol1', role: 'VOLUNTEER' });
  assert.deepEqual(volunteerBoard.viewer, { role: 'VOLUNTEER', canClaim: true, claimBlockedReason: null });
  const mine = volunteerBoard.claimedPickups.find((item) => item.assignmentId === 'asg_stalled');
  assert.equal(mine.mine, true);
  assert.deepEqual(mine.volunteer, { name: 'Vol One', isYou: true });
  assert.equal(volunteerBoard.claimedPickups.find((item) => item.assignmentId === 'asg_mumbai').volunteer, null);
  assert.equal(mine.backup.suggestedVolunteer.name, 'Close Volunteer');

  profiles.set('vol_usr_vol2', {
    volunteerId: 'vol_usr_vol2',
    userId: 'usr_vol2',
    name: 'Close Volunteer',
    region: 'Delhi',
    latitude: 28.65,
    longitude: 77.25,
    availability: 'BUSY',
  });
  const busyBoard = await service.getBoard({ userId: 'usr_vol2', role: 'VOLUNTEER' });
  assert.deepEqual(busyBoard.viewer, {
    role: 'VOLUNTEER',
    canClaim: false,
    claimBlockedReason: 'VOLUNTEER_NOT_AVAILABLE',
  });
  const missingProfileBoard = await service.getBoard({ userId: 'usr_missing', role: 'VOLUNTEER' });
  assert.deepEqual(missingProfileBoard.viewer, {
    role: 'VOLUNTEER',
    canClaim: false,
    claimBlockedReason: 'VOLUNTEER_PROFILE_REQUIRED',
  });
  profiles.set('vol_usr_vol2', {
    volunteerId: 'vol_usr_vol2',
    userId: 'usr_vol2',
    name: 'Close Volunteer',
    region: 'Delhi',
    latitude: 28.65,
    longitude: 77.25,
    availability: 'AVAILABLE',
    reservedForRequestId: 'req_other',
  });
  const reservedBoard = await service.getBoard({ userId: 'usr_vol2', role: 'VOLUNTEER' });
  assert.deepEqual(reservedBoard.viewer, {
    role: 'VOLUNTEER',
    canClaim: false,
    claimBlockedReason: 'VOLUNTEER_ALREADY_ASSIGNED',
  });
});

test('open-for-claim validates scope and stock, transitions safely, and rolls back reservation on a race', async () => {
  const baseRequest = {
    requestId: 'req_1',
    citizenId: 'usr_citizen',
    region: 'Delhi',
    assistanceType: 'BLANKETS',
    quantity: 5,
    urgency: 'HIGH',
    status: 'PENDING_APPROVAL',
    latitude: 28.6139,
    longitude: 77.209,
    description: 'private request',
  };
  const pendingNgo = { ngoId: 'ngo_pending', name: 'Pending', region: 'Delhi', verificationStatus: 'PENDING', latitude: 28.6139, longitude: 77.209 };
  const secondNgo = { ngoId: 'ngo_2', name: 'Second NGO', region: 'Delhi', verificationStatus: 'VERIFIED', latitude: 28.62, longitude: 77.22 };

  function setup({ request = baseRequest, ngoMap = { ngo_1: verifiedNgo, ngo_2: secondNgo, ngo_pending: pendingNgo }, recs = [{ requestId: 'req_1', ngoId: 'ngo_1' }], store, matching, reserve, release } = {}) {
    const requestStore = store || createRequestStore([request]);
    const calls = [];
    const events = [];
    const audits = [];
    const validationInputs = [];
    const service = buildService({
      requests: requestStore,
      recommendations: { getByRequest: async () => recs },
      volunteerRepo: { getById: async () => null },
      serviceClient: {
        async getNgo(ngoId) {
          if (!ngoMap[ngoId]) throw new Error('not found');
          return ngoMap[ngoId];
        },
      },
      matching: {
        validate: async (req, options) => {
          validationInputs.push({ req, options });
          return matching ? matching(req, options) : { valid: true, checks: [{ name: 'ok', passed: true }], ngo: ngoMap[options.ngoId] };
        },
      },
      inventoryService: {
        reserve: async (...args) => {
          calls.push(['reserve', ...args]);
          return reserve ? reserve(...args) : { ok: true };
        },
        release: async (...args) => {
          calls.push(['release', ...args]);
          return release ? release(...args) : { ok: true };
        },
      },
      events: { publishNotification: async (body) => events.push(body) },
      auditRepo: { log: async (entry) => { audits.push(entry); return entry; } },
    });
    return { service, store: requestStore, calls, events, audits, validationInputs };
  }

  const success = setup();
  const opened = await success.service.openForClaim({
    requestId: 'req_1',
    ngoId: 'ngo_1',
    actor: openActor(),
  });
  assert.equal(opened.status, 'OPEN_FOR_CLAIM');
  assert.equal(opened.ngoId, 'ngo_1');
  const storedOpen = success.store.items.get('req_1');
  assert.equal(storedOpen.status, 'OPEN_FOR_CLAIM');
  assert.equal(storedOpen.ngoId, 'ngo_1');
  assert.equal(storedOpen.openedBy, 'usr_ngo');
  assert.equal(storedOpen.priorityScore, 0);
  assert.match(storedOpen.openToken, /^opn_/);
  assert.ok(storedOpen.openedAt);
  assert.equal(success.validationInputs.length, 1);
  assert.deepEqual(success.validationInputs[0].options, {
    ngoId: 'ngo_1',
    requireVolunteer: false,
    allowedStatuses: ['PENDING_APPROVAL'],
  });
  assert.deepEqual(success.calls, [[
    'reserve', 'ngo_1', 'BLANKETS', 5, { actorId: 'usr_ngo', requestId: 'req_1', region: 'Delhi' },
  ]]);
  assert.equal(success.events.length, 1);
  assert.equal(success.events[0].event, 'REQUEST_OPENED_FOR_CLAIM');
  assert.equal(success.events[0].recipientId, 'usr_citizen');
  assert.equal(success.audits[0].action, 'REQUEST_OPENED_FOR_CLAIM');
  assert.equal(success.audits[0].entityId, 'req_1');

  const admin = setup({ recs: [] });
  const adminOpened = await admin.service.openForClaim({
    requestId: 'req_1',
    ngoId: 'ngo_1',
    actor: { userId: 'usr_admin', role: 'ADMIN' },
  });
  assert.equal(adminOpened.status, 'OPEN_FOR_CLAIM');
  assert.equal(admin.store.items.get('req_1').status, 'OPEN_FOR_CLAIM');

  const wrongScope = setup();
  await assert.rejects(
    () => wrongScope.service.openForClaim({
      requestId: 'req_1',
      ngoId: 'ngo_1',
      actor: openActor({ ngoIds: ['ngo_2'] }),
    }),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  assert.equal(wrongScope.store.items.get('req_1').status, 'PENDING_APPROVAL');
  assert.equal(wrongScope.calls.length, 0);

  const notRecommended = setup({ recs: [{ requestId: 'req_1', ngoId: 'ngo_1' }] });
  await assert.rejects(
    () => notRecommended.service.openForClaim({
      requestId: 'req_1',
      ngoId: 'ngo_2',
      actor: openActor({ ngoIds: ['ngo_2'] }),
    }),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  assert.equal(notRecommended.validationInputs.length, 0);
  assert.equal(notRecommended.calls.length, 0);

  const noRecommendationData = setup({ recs: [] });
  await assert.rejects(
    () => noRecommendationData.service.openForClaim({
      requestId: 'req_1',
      ngoId: 'ngo_1',
      actor: openActor(),
    }),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  assert.equal(noRecommendationData.calls.length, 0);

  const unverified = setup({ recs: [{ requestId: 'req_1', ngoId: 'ngo_pending' }] });
  await assert.rejects(
    () => unverified.service.openForClaim({
      requestId: 'req_1',
      ngoId: 'ngo_pending',
      actor: openActor({ ngoIds: ['ngo_pending'] }),
    }),
    (err) => err.status === 403 && err.code === 'NGO_NOT_VERIFIED',
  );
  assert.equal(unverified.validationInputs.length, 0);
  assert.equal(unverified.calls.length, 0);

  const invalid = setup({
    matching: async () => ({ valid: false, checks: [{ name: 'within_coverage', passed: false }] }),
  });
  await assert.rejects(
    () => invalid.service.openForClaim({ requestId: 'req_1', ngoId: 'ngo_1', actor: { userId: 'usr_admin', role: 'ADMIN' } }),
    (err) => err.status === 422
      && err.code === 'VALIDATION_FAILED'
      && err.details[0].name === 'within_coverage',
  );
  assert.equal(invalid.calls.length, 0);

  const noStock = setup({ reserve: async () => ({ ok: false, reason: 'INSUFFICIENT_STOCK' }) });
  await assert.rejects(
    () => noStock.service.openForClaim({ requestId: 'req_1', ngoId: 'ngo_1', actor: openActor() }),
    (err) => err.status === 409 && err.code === 'INSUFFICIENT_STOCK',
  );
  assert.equal(noStock.store.items.get('req_1').status, 'PENDING_APPROVAL');
  assert.equal(noStock.calls.length, 1);
  assert.equal(noStock.calls[0][0], 'reserve');

  const raceStore = createRequestStore([baseRequest]);
  raceStore.transition = async () => ({ ok: false, item: null });
  const race = setup({ store: raceStore });
  await assert.rejects(
    () => race.service.openForClaim({ requestId: 'req_1', ngoId: 'ngo_1', actor: openActor() }),
    (err) => err.status === 409 && err.code === 'INVALID_STATE',
  );
  assert.deepEqual(race.calls.map((call) => call[0]), ['reserve', 'release']);
  assert.equal(race.calls[1][1], 'ngo_1');
  assert.equal(race.calls[1][2], 'BLANKETS');
  assert.equal(race.calls[1][3], 5);
  assert.equal(race.store.items.get('req_1').status, 'PENDING_APPROVAL');
  assert.equal(race.events.length, 0);
  assert.equal(race.audits.length, 0);

  const alreadyOpen = setup({
    request: { ...baseRequest, status: 'OPEN_FOR_CLAIM', ngoId: 'ngo_1', openToken: 'existing' },
  });
  await assert.rejects(
    () => alreadyOpen.service.openForClaim({ requestId: 'req_1', ngoId: 'ngo_1', actor: { userId: 'usr_admin', role: 'ADMIN' } }),
    (err) => err.status === 409 && err.code === 'INVALID_STATE',
  );
  assert.equal(alreadyOpen.calls.length, 0);
});

test('claim enforces volunteer profile/availability and delegates open-token claims safely under concurrency', async () => {
  const openRequest = {
    requestId: 'req_open',
    citizenId: 'usr_citizen',
    region: 'Delhi',
    assistanceType: 'BLANKETS',
    quantity: 3,
    urgency: 'HIGH',
    latitude: 28.6139,
    longitude: 77.209,
    status: 'OPEN_FOR_CLAIM',
    ngoId: 'ngo_1',
    openToken: 'opn_test',
    openedBy: 'usr_admin',
    openedAt: minutesAgo(5),
    priorityScore: 70,
  };
  const profiles = new Map([
    ['vol_usr_v1', { volunteerId: 'vol_usr_v1', userId: 'usr_v1', name: 'Asha', region: 'Delhi', availability: 'AVAILABLE' }],
    ['vol_usr_v2', { volunteerId: 'vol_usr_v2', userId: 'usr_v2', name: 'Vikram', region: 'Delhi', availability: 'AVAILABLE' }],
    ['vol_usr_busy', { volunteerId: 'vol_usr_busy', userId: 'usr_busy', name: 'Busy', region: 'Delhi', availability: 'BUSY' }],
  ]);
  const volunteerRepo = { getById: async (volunteerId) => profiles.get(volunteerId) || null };
  const serviceClient = {
    async getNgo(ngoId) {
      if (ngoId !== 'ngo_1') throw new Error('not found');
      return verifiedNgo;
    },
  };

  const delegatedCalls = [];
  const delegated = buildService({
    requests: createRequestStore([openRequest]),
    volunteerRepo,
    serviceClient,
    assignmentService: {
      claim: async (request, input) => {
        delegatedCalls.push({ request, input });
        return { assignmentId: 'asg_delegated' };
      },
    },
    auditRepo: {
      log: async (entry) => {
        delegatedCalls.push({ audit: entry });
        return entry;
      },
    },
  });

  const claimActor = { userId: 'usr_v1', role: 'VOLUNTEER' };
  await assert.rejects(
    () => delegated.claim('req_open', { userId: 'usr_v1', role: 'CITIZEN' }),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  await assert.rejects(
    () => delegated.claim('req_open', { userId: 'usr_none', role: 'VOLUNTEER' }),
    (err) => err.status === 409 && err.code === 'VOLUNTEER_PROFILE_REQUIRED',
  );
  await assert.rejects(
    () => delegated.claim('req_open', { userId: 'usr_busy', role: 'VOLUNTEER' }),
    (err) => err.status === 409 && err.code === 'VOLUNTEER_NOT_AVAILABLE',
  );
  assert.equal(delegatedCalls.length, 0);

  const claimed = await delegated.claim('req_open', claimActor);
  assert.deepEqual(claimed, { assignment: { assignmentId: 'asg_delegated' } });
  assert.equal(delegatedCalls.length, 2);
  assert.equal(delegatedCalls[0].request.requestId, 'req_open');
  assert.deepEqual(delegatedCalls[0].input, {
    volunteerId: 'vol_usr_v1',
    volunteerName: 'Asha',
    pickup: { name: verifiedNgo.name, latitude: verifiedNgo.latitude, longitude: verifiedNgo.longitude },
    actorId: 'usr_v1',
  });
  assert.equal(delegatedCalls[1].audit.action, 'REQUEST_CLAIMED');
  assert.equal(delegatedCalls[1].audit.volunteerId, 'vol_usr_v1');

  const alreadyStore = createRequestStore([{
    ...openRequest,
    status: 'ASSIGNED',
    assignmentId: 'asg_existing',
    volunteerId: 'vol_usr_v2',
  }]);
  const already = buildService({
    requests: alreadyStore,
    volunteerRepo,
    serviceClient,
    assignmentService: { claim: async () => assert.fail('should not delegate claimed request') },
  });
  await assert.rejects(
    () => already.claim('req_open', claimActor),
    (err) => err.status === 409 && err.code === 'ALREADY_CLAIMED',
  );

  const pending = buildService({
    requests: createRequestStore([{ ...openRequest, status: 'PENDING_APPROVAL', ngoId: undefined }]),
    volunteerRepo,
    serviceClient,
    assignmentService: { claim: async () => assert.fail('should not delegate pending request') },
  });
  await assert.rejects(
    () => pending.claim('req_open', claimActor),
    (err) => err.status === 409 && err.code === 'INVALID_STATE',
  );
  await assert.rejects(
    () => pending.claim('req_missing', claimActor),
    (err) => err.status === 404 && err.code === 'REQUEST_NOT_FOUND',
  );

  const raceStore = createRequestStore([openRequest]);
  const putCalls = [];
  const timedEvents = [];
  const assignmentsRepo = {
    async put(assignment) {
      putCalls.push(assignment);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return assignment;
    },
    async queryByStatus() { return []; },
    async getById() { return null; },
    async update() { return null; },
  };
  const realAssignmentService = createAssignmentService({
    config: { buckets: {}, presignExpiresSec: 60 },
    repositories: { assignments: assignmentsRepo, requests: raceStore },
    publicS3: {},
    events: { async publishNotification(body) { timedEvents.push(body); return true; } },
    logger: { info() {}, warn() {}, error() {} },
    inventoryService: { fulfill: async () => ({ ok: true }), release: async () => ({ ok: true }) },
  });
  let reserveCalls = 0;
  let releaseCalls = 0;
  const racing = buildService({
    requests: raceStore,
    volunteerRepo,
    serviceClient,
    assignmentService: realAssignmentService,
    inventoryService: {
      reserve: async () => { reserveCalls += 1; return { ok: true }; },
      release: async () => { releaseCalls += 1; return { ok: true }; },
    },
  });
  const results = await Promise.allSettled([
    racing.claim('req_open', { userId: 'usr_v1', role: 'VOLUNTEER' }),
    racing.claim('req_open', { userId: 'usr_v2', role: 'VOLUNTEER' }),
  ]);
  const fulfilled = results.filter((result) => result.status === 'fulfilled');
  const rejected = results.filter((result) => result.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.status, 409);
  assert.equal(rejected[0].reason.code, 'ALREADY_CLAIMED');
  assert.equal(putCalls.length, 1);
  assert.equal(reserveCalls, 0);
  assert.equal(releaseCalls, 0);
  const finalRequest = raceStore.items.get('req_open');
  assert.equal(finalRequest.status, 'ASSIGNED');
  assert.equal(finalRequest.assignmentId, putCalls[0].assignmentId);
  assert.equal(putCalls[0].volunteerId.startsWith('vol_usr_v'), true);
  assert.equal(putCalls[0].ngoId, 'ngo_1');
  assert.ok(timedEvents.some((event) => event.event === 'ASSIGNMENT_CREATED'));
  assert.ok(timedEvents.some((event) => event.event === 'REQUEST_CLAIMED' && event.recipientRole === 'CITIZEN'));
  assert.ok(timedEvents.some((event) => event.event === 'REQUEST_CLAIMED' && event.recipientRole === 'NGO'));

  const rollbackStore = createRequestStore([openRequest]);
  const failingAssignments = {
    async put() { throw new Error('assignment store unavailable'); },
    async queryByStatus() { return []; },
    async getById() { return null; },
    async update() { return null; },
  };
  const failing = createAssignmentService({
    config: {},
    repositories: { assignments: failingAssignments, requests: rollbackStore },
    publicS3: {},
    events: { async publishNotification() { return true; } },
    logger: { info() {}, warn() {}, error() {} },
  });
  await assert.rejects(
    () => failing.claim(openRequest, { volunteerId: 'vol_usr_v1', volunteerName: 'Asha', pickup: null, actorId: 'usr_v1' }),
    /assignment store unavailable/,
  );
  const rolledBack = rollbackStore.items.get('req_open');
  assert.equal(rolledBack.status, 'OPEN_FOR_CLAIM');
  assert.equal(rolledBack.assignmentId, undefined);
  assert.equal(rolledBack.volunteerId, undefined);
  assert.equal(rolledBack.openToken, 'opn_test');
  assert.equal(rolledBack.ngoId, 'ngo_1');
});

test('claim reserves the volunteer atomically and releases the reservation when assignment creation fails', async () => {
  const openRequest = {
    requestId: 'req_open',
    citizenId: 'usr_citizen',
    region: 'Delhi',
    assistanceType: 'BLANKETS',
    quantity: 3,
    urgency: 'HIGH',
    latitude: 28.6139,
    longitude: 77.209,
    status: 'OPEN_FOR_CLAIM',
    ngoId: 'ngo_1',
    openToken: 'opn_test',
    openedBy: 'usr_admin',
    openedAt: minutesAgo(5),
    priorityScore: 70,
  };
  const profile = {
    volunteerId: 'vol_usr_v1',
    userId: 'usr_v1',
    name: 'Asha',
    region: 'Delhi',
    availability: 'AVAILABLE',
  };
  const reservations = [];
  const releases = [];
  const volunteerRepo = {
    getById: async (volunteerId) => (volunteerId === profile.volunteerId ? structuredClone(profile) : null),
    reserveForRequest: async (volunteerId, requestId, reservationId) => {
      reservations.push({ volunteerId, requestId, reservationId });
      return { ok: true };
    },
    releaseReservation: async (volunteerId, reservationId) => {
      releases.push({ volunteerId, reservationId });
      return { ok: true };
    },
  };
  const serviceClient = {
    async getNgo() {
      return verifiedNgo;
    },
  };
  const delegated = [];
  const claimed = buildService({
    requests: createRequestStore([openRequest]),
    volunteerRepo,
    serviceClient,
    assignmentService: {
      claim: async (_request, input) => {
        delegated.push(input);
        return { assignmentId: 'asg_reserved' };
      },
    },
  });
  await claimed.claim('req_open', { userId: 'usr_v1', role: 'VOLUNTEER' });
  assert.equal(reservations.length, 1);
  assert.equal(reservations[0].requestId, 'req_open');
  assert.equal(delegated[0].volunteerReservationId, reservations[0].reservationId);
  assert.equal(releases.length, 0);

  const rejectedReservation = buildService({
    requests: createRequestStore([openRequest]),
    volunteerRepo: {
      ...volunteerRepo,
      reserveForRequest: async () => ({ ok: false }),
    },
    serviceClient,
    assignmentService: { claim: async () => assert.fail('must not claim without a reservation') },
  });
  await assert.rejects(
    () => rejectedReservation.claim('req_open', { userId: 'usr_v1', role: 'VOLUNTEER' }),
    (err) => err.status === 409 && err.code === 'VOLUNTEER_ALREADY_ASSIGNED',
  );

  const failing = buildService({
    requests: createRequestStore([openRequest]),
    volunteerRepo,
    serviceClient,
    assignmentService: {
      claim: async () => {
        throw new Error('assignment write failed');
      },
    },
  });
  await assert.rejects(
    () => failing.claim('req_open', { userId: 'usr_v1', role: 'VOLUNTEER' }),
    /assignment write failed/,
  );
  assert.equal(releases.length, 1);
  assert.equal(releases[0].volunteerId, 'vol_usr_v1');
  assert.equal(releases[0].reservationId, reservations[1].reservationId);
});

test('approval releases reserved stock when conditional assignment creation loses a state race', async () => {
  const request = {
    requestId: 'req_pending',
    citizenId: 'usr_citizen',
    region: 'Delhi',
    assistanceType: 'BLANKETS',
    quantity: 4,
    urgency: 'HIGH',
    status: 'PENDING_APPROVAL',
    latitude: 28.6139,
    longitude: 77.209,
  };
  const baseStore = createRequestStore([request]);
  let transitionOpts;
  const store = {
    ...baseStore,
    async transition(requestId, opts) {
      transitionOpts = opts;
      return { ok: false, item: null };
    },
  };
  const calls = [];
  let putCalls = 0;
  const assignmentService = createAssignmentService({
    config: {},
    repositories: {
      requests: store,
      assignments: {
        async put() { putCalls += 1; },
      },
    },
    publicS3: {},
    events: { async publishNotification() { return true; } },
    logger: { info() {}, warn() {}, error() {} },
  });
  const approvals = createApprovalService({
    repositories: {
      requests: store,
      recommendations: { updateStatus: async () => assert.fail('must not update recommendation on failure') },
    },
    matching: {
      validate: async () => ({ valid: true, checks: [], ngo: verifiedNgo }),
    },
    inventoryService: {
      reserve: async (...args) => { calls.push(['reserve', ...args]); return { ok: true }; },
      release: async (...args) => { calls.push(['release', ...args]); return { ok: true }; },
    },
    assignmentService,
    events: {
      publishNotification: async () => assert.fail('must not notify on failure'),
      publishWorkflowEvent: async () => assert.fail('must not publish workflow on failure'),
    },
    logger: { info() {}, warn() {}, error() {} },
  });

  await assert.rejects(
    () => approvals.approve({
      requestId: 'req_pending',
      ngoId: 'ngo_1',
      volunteerId: 'usr_v1',
      actorId: 'usr_admin',
    }),
    (err) => err.status === 409 && err.code === 'INVALID_STATE',
  );
  assert.deepEqual(calls.map((call) => call[0]), ['reserve', 'release']);
  assert.equal(calls[0][1], 'ngo_1');
  assert.equal(calls[0][2], 'BLANKETS');
  assert.equal(calls[0][3], 4);
  assert.deepEqual(calls[1], calls[0].map((value, index) => (index === 0 ? 'release' : value)));
  assert.equal(transitionOpts.to, 'ASSIGNED');
  assert.deepEqual(transitionOpts.from, ['SUBMITTED', 'AI_ANALYZED', 'PENDING_APPROVAL']);
  assert.deepEqual(transitionOpts.absent, ['assignmentId']);
  assert.equal(putCalls, 0);
  assert.equal(baseStore.items.get('req_pending').status, 'PENDING_APPROVAL');
});

test('withdraw enforces NGO ownership and restores the open bundle when stock release fails', async () => {
  const openRequest = {
    requestId: 'req_open',
    citizenId: 'usr_citizen',
    region: 'Delhi',
    assistanceType: 'BLANKETS',
    quantity: 5,
    urgency: 'HIGH',
    status: 'OPEN_FOR_CLAIM',
    ngoId: 'ngo_1',
    openToken: 'opn_original',
    openedBy: 'usr_ngo',
    openedAt: minutesAgo(10),
    priorityScore: 33,
  };
  const audits = [];
  const setup = ({ release } = {}) => {
    const store = createRequestStore([openRequest]);
    const calls = [];
    const service = buildService({
      requests: store,
      serviceClient: {
        async getNgo(ngoId) {
          if (ngoId === 'ngo_1') return verifiedNgo;
          throw new Error('not found');
        },
      },
      inventoryService: {
        async release(...args) {
          calls.push(args);
          return release ? release(...args) : { ok: true };
        },
      },
      auditRepo: {
        log: async (entry) => {
          audits.push(entry);
          return entry;
        },
      },
    });
    return { service, store, calls };
  };

  const success = setup();
  const withdrawn = await success.service.withdraw('req_open', {
    userId: 'usr_ngo',
    role: 'NGO',
    ngoIds: ['ngo_1'],
  });
  assert.deepEqual(withdrawn, { requestId: 'req_open', status: 'PENDING_APPROVAL' });
  const stored = success.store.items.get('req_open');
  assert.equal(stored.status, 'PENDING_APPROVAL');
  assert.equal(stored.ngoId, undefined);
  assert.equal(stored.openedBy, undefined);
  assert.equal(stored.openedAt, undefined);
  assert.match(stored.openToken, /^wdr_/);
  assert.equal(stored.priorityScore, 33);
  assert.equal(success.calls.length, 1);
  assert.deepEqual(success.calls[0], [
    'ngo_1', 'BLANKETS', 5, { actorId: 'usr_ngo', requestId: 'req_open', region: 'Delhi' },
  ]);
  assert.equal(audits[0].action, 'REQUEST_OPEN_CLAIM_WITHDRAWN');
  assert.equal(audits[0].ngoId, 'ngo_1');

  const forbidden = setup();
  await assert.rejects(
    () => forbidden.service.withdraw('req_open', { userId: 'usr_other', role: 'NGO', ngoIds: ['ngo_2'] }),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  assert.equal(forbidden.store.items.get('req_open').status, 'OPEN_FOR_CLAIM');
  assert.equal(forbidden.calls.length, 0);

  const failed = setup({ release: async () => ({ ok: false, reason: 'NOTHING_RESERVED' }) });
  await assert.rejects(
    () => failed.service.withdraw('req_open', { userId: 'usr_admin', role: 'ADMIN' }),
    (err) => err.status === 500 && err.code === 'STOCK_RELEASE_FAILED',
  );
  const restored = failed.store.items.get('req_open');
  assert.equal(restored.status, 'OPEN_FOR_CLAIM');
  assert.equal(restored.ngoId, 'ngo_1');
  assert.equal(restored.openToken, 'opn_original');
  assert.equal(restored.openedBy, 'usr_ngo');
  assert.equal(restored.openedAt, openRequest.openedAt);
  assert.equal(restored.priorityScore, 33);
  assert.equal(failed.calls.length, 1);

  const invalid = setup();
  invalid.store.items.set('req_open', { ...openRequest, status: 'ASSIGNED', assignmentId: 'asg_1' });
  await assert.rejects(
    () => invalid.service.withdraw('req_open', { userId: 'usr_admin', role: 'ADMIN' }),
    (err) => err.status === 409 && err.code === 'INVALID_STATE',
  );
  assert.equal(invalid.calls.length, 0);
});

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

async function authHeaders(user, config) {
  return { authorization: `Bearer ${await signLocalJwt(config, user)}` };
}

test('blanket run HTTP routes enforce identity, validation, and admin/NGO delegation', async () => {
  const config = {
    nodeEnv: 'test',
    appEnv: 'local',
    authMode: 'local',
    internalServiceSecret: 'test-internal',
    jwtSecret: 'test-jwt',
    jwtExpiresIn: '1h',
  };
  const boardCalls = [];
  const claimCalls = [];
  const withdrawCalls = [];
  const adminCalls = [];
  const autoCalls = [];
  const fakeBlanket = {
    async getBoard(user, query) {
      boardCalls.push({ user, query });
      return { generatedAt: new Date().toISOString(), viewer: { role: user.role }, echo: query };
    },
    async claim(requestId, user) {
      claimCalls.push({ requestId, user });
      return { assignment: { assignmentId: 'asg_route' } };
    },
    async withdraw(requestId, user) {
      withdrawCalls.push({ requestId, user });
      return { requestId, status: 'PENDING_APPROVAL' };
    },
  };
  const { app } = createApp({
    config,
    authService: {
      async registerUser() {},
      async getProfile() {},
      async findNearbyNgos() { return []; },
    },
    reliefServices: {
      requestService: {},
      inventoryService: {},
      blanketRunService: fakeBlanket,
    },
    notificationService: {
      async list() { return []; },
      async markRead() { return {}; },
      async setPreferences() { return {}; },
    },
    adminService: {
      async openForClaim(input, actor) {
        adminCalls.push({ input, actor });
        return { requestId: input.requestId, status: 'OPEN_FOR_CLAIM', ngoId: input.ngoId };
      },
      async autoAssign(input, actor) {
        autoCalls.push({ input, actor });
        return {
          assignment: { assignmentId: 'asg_auto' },
          selection: { ngoId: input.ngoId || 'ngo_nearest', volunteerId: 'vol_nearest' },
        };
      },
    },
  });
  const { server, url } = await listen(app);
  const citizenHeaders = await authHeaders({ userId: 'usr_citizen', email: 'c@example.com', role: 'CITIZEN', ngoIds: [] }, config);
  const volunteerHeaders = await authHeaders({ userId: 'usr_v1', email: 'v@example.com', role: 'VOLUNTEER', ngoIds: [] }, config);
  const adminHeaders = await authHeaders({ userId: 'usr_admin', email: 'a@example.com', role: 'ADMIN', ngoIds: [] }, config);
  const ngoHeaders = await authHeaders({ userId: 'usr_ngo', email: 'n@example.com', role: 'NGO', ngoIds: ['ngo_1'] }, config);

  try {
    const noAuth = await fetch(`${url}/api/relief/blanket-run`);
    assert.equal(noAuth.status, 401);

    const board = await fetch(`${url}/api/relief/blanket-run?region=Delhi&category=BLANKETS`, {
      headers: citizenHeaders,
    });
    assert.equal(board.status, 200);
    assert.equal((await board.json()).echo.region, 'Delhi');
    assert.equal(boardCalls[0].query.category, 'BLANKETS');
    assert.equal(boardCalls[0].user.role, 'CITIZEN');

    const badCategory = await fetch(`${url}/api/relief/blanket-run?category=INVALID`, {
      headers: citizenHeaders,
    });
    assert.equal(badCategory.status, 400);
    assert.equal((await badCategory.json()).error.code, 'VALIDATION_ERROR');
    assert.equal(boardCalls.length, 1);

    const claimed = await fetch(`${url}/api/relief/blanket-run/req_1/claim`, {
      method: 'POST',
      headers: volunteerHeaders,
    });
    assert.equal(claimed.status, 200);
    assert.equal((await claimed.json()).assignment.assignmentId, 'asg_route');
    assert.equal(claimCalls[0].requestId, 'req_1');
    assert.equal(claimCalls[0].user.role, 'VOLUNTEER');

    const withdrawn = await fetch(`${url}/api/relief/blanket-run/req_1/withdraw`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(withdrawn.status, 200);
    assert.equal((await withdrawn.json()).status, 'PENDING_APPROVAL');
    assert.equal(withdrawCalls[0].requestId, 'req_1');

    const badParams = await fetch(`${url}/api/relief/blanket-run/%20/claim`, {
      method: 'POST',
      headers: volunteerHeaders,
    });
    assert.equal(badParams.status, 400);
    assert.equal((await badParams.json()).error.code, 'VALIDATION_ERROR');
    assert.equal(claimCalls.length, 1);

    const volunteerOpen = await fetch(`${url}/api/admin/recommendations/req_1/open-for-claim`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...volunteerHeaders },
      body: JSON.stringify({ ngoId: 'ngo_1' }),
    });
    assert.equal(volunteerOpen.status, 403);
    assert.equal(adminCalls.length, 0);

    const missingNgo = await fetch(`${url}/api/admin/recommendations/req_1/open-for-claim`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...adminHeaders },
      body: JSON.stringify({}),
    });
    assert.equal(missingNgo.status, 400);
    assert.equal((await missingNgo.json()).error.code, 'VALIDATION_ERROR');
    assert.equal(adminCalls.length, 0);

    const opened = await fetch(`${url}/api/admin/recommendations/req_1/open-for-claim`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...adminHeaders },
      body: JSON.stringify({ ngoId: 'ngo_1' }),
    });
    assert.equal(opened.status, 200);
    assert.equal((await opened.json()).status, 'OPEN_FOR_CLAIM');
    assert.deepEqual(adminCalls[0].input, { requestId: 'req_1', ngoId: 'ngo_1' });
    assert.equal(adminCalls[0].actor.userId, 'usr_admin');

    const volunteerAuto = await fetch(`${url}/api/admin/recommendations/req_1/auto-assign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...volunteerHeaders },
      body: JSON.stringify({ ngoId: 'ngo_1' }),
    });
    assert.equal(volunteerAuto.status, 403);
    assert.equal(autoCalls.length, 0);

    const invalidAuto = await fetch(`${url}/api/admin/recommendations/req_1/auto-assign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...adminHeaders },
      body: JSON.stringify({ ngoId: '' }),
    });
    assert.equal(invalidAuto.status, 400);
    assert.equal((await invalidAuto.json()).error.code, 'VALIDATION_ERROR');
    assert.equal(autoCalls.length, 0);

    const adminAuto = await fetch(`${url}/api/admin/recommendations/req_1/auto-assign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...adminHeaders },
      body: JSON.stringify({}),
    });
    assert.equal(adminAuto.status, 200);
    assert.equal((await adminAuto.json()).assignment.assignmentId, 'asg_auto');
    assert.deepEqual(autoCalls[0].input, { requestId: 'req_1' });
    assert.equal(autoCalls[0].actor.role, 'ADMIN');

    const ngoAuto = await fetch(`${url}/api/admin/recommendations/req_1/auto-assign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...ngoHeaders },
      body: JSON.stringify({ ngoId: 'ngo_1' }),
    });
    assert.equal(ngoAuto.status, 200);
    assert.deepEqual(autoCalls[1].input, { requestId: 'req_1', ngoId: 'ngo_1' });
    assert.equal(autoCalls[1].actor.role, 'NGO');
  } finally {
    server.close();
  }
});