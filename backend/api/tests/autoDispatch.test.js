import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminService } from '../modules/admin/services/adminService.js';
import { createApprovalService } from '../modules/relief/services/approvalService.js';
import { createAssignmentService } from '../modules/relief/services/assignmentService.js';
import { createAutoDispatchService } from '../modules/relief/services/autoDispatchService.js';

const request = {
  requestId: 'req_auto',
  citizenId: 'usr_citizen',
  region: 'Delhi',
  assistanceType: 'BLANKETS',
  quantity: 4,
  urgency: 'HIGH',
  status: 'PENDING_APPROVAL',
  latitude: 28.6139,
  longitude: 77.209,
  aiRecommendation: {},
};

function createRequestStore(initial = []) {
  const items = new Map(initial.map((item) => [item.requestId, structuredClone(item)]));
  return {
    items,
    async getById(requestId) {
      return items.has(requestId) ? structuredClone(items.get(requestId)) : null;
    },
    async update(requestId, patch) {
      const current = items.get(requestId);
      if (!current) return null;
      const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
      items.set(requestId, next);
      return structuredClone(next);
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

function createAssignmentStore() {
  const items = new Map();
  return {
    items,
    async put(assignment) {
      items.set(assignment.assignmentId, structuredClone(assignment));
      return assignment;
    },
    async getById(assignmentId) {
      return items.has(assignmentId) ? structuredClone(items.get(assignmentId)) : null;
    },
    async update(assignmentId, patch) {
      const current = items.get(assignmentId);
      if (!current) return null;
      const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
      items.set(assignmentId, next);
      return structuredClone(next);
    },
    async queryByStatus() {
      return [];
    },
  };
}

function createVolunteerStore(profiles = []) {
  const items = new Map(profiles.map((profile) => [profile.volunteerId, structuredClone(profile)]));
  return {
    items,
    reserveCalls: [],
    releaseCalls: [],
    async getById(volunteerId) {
      return items.has(volunteerId) ? structuredClone(items.get(volunteerId)) : null;
    },
    async reserveForRequest(volunteerId, requestId, reservationId) {
      this.reserveCalls.push({ volunteerId, requestId, reservationId });
      const volunteer = items.get(volunteerId);
      if (!volunteer || volunteer.availability !== 'AVAILABLE' || volunteer.reservedForRequestId) {
        return { ok: false, volunteer: null };
      }
      volunteer.reservedForRequestId = requestId;
      volunteer.reservationId = reservationId;
      volunteer.reservedAt = new Date().toISOString();
      return { ok: true, volunteer: structuredClone(volunteer) };
    },
    async releaseReservation(volunteerId, reservationId) {
      this.releaseCalls.push({ volunteerId, reservationId });
      const volunteer = items.get(volunteerId);
      if (!volunteer || volunteer.reservationId !== reservationId) {
        return { ok: false, volunteer: null };
      }
      delete volunteer.reservedForRequestId;
      delete volunteer.reservationId;
      delete volunteer.reservedAt;
      return { ok: true, volunteer: structuredClone(volunteer) };
    },
  };
}

const ngos = {
  ngo_near: {
    ngoId: 'ngo_near',
    name: 'Near NGO',
    region: 'Delhi',
    verificationStatus: 'VERIFIED',
    latitude: 28.615,
    longitude: 77.21,
    coverageRadiusKm: 20,
    categories: ['BLANKETS'],
  },
  ngo_far: {
    ngoId: 'ngo_far',
    name: 'Far NGO',
    region: 'Delhi',
    verificationStatus: 'VERIFIED',
    latitude: 28.75,
    longitude: 77.35,
    coverageRadiusKm: 30,
    categories: ['BLANKETS'],
  },
  ngo_low_stock: {
    ngoId: 'ngo_low_stock',
    name: 'Low Stock NGO',
    region: 'Delhi',
    verificationStatus: 'VERIFIED',
    latitude: 28.614,
    longitude: 77.2095,
    coverageRadiusKm: 10,
    categories: ['BLANKETS'],
  },
  ngo_pending: {
    ngoId: 'ngo_pending',
    name: 'Pending NGO',
    region: 'Delhi',
    verificationStatus: 'PENDING',
    latitude: 28.6139,
    longitude: 77.209,
    coverageRadiusKm: 10,
    categories: ['BLANKETS'],
  },
};

const volunteers = [
  {
    volunteerId: 'vol_far',
    name: 'Far Volunteer',
    region: 'Delhi',
    latitude: 28.8,
    longitude: 77.4,
    availability: 'AVAILABLE',
  },
  {
    volunteerId: 'vol_near',
    name: 'Near Volunteer',
    region: 'Delhi',
    latitude: 28.616,
    longitude: 77.211,
    availability: 'AVAILABLE',
  },
  {
    volunteerId: 'vol_busy',
    name: 'Busy Volunteer',
    region: 'Delhi',
    latitude: 28.616,
    longitude: 77.211,
    availability: 'BUSY',
  },
  {
    volunteerId: 'vol_reserved',
    name: 'Reserved Volunteer',
    region: 'Delhi',
    latitude: 28.616,
    longitude: 77.211,
    availability: 'AVAILABLE',
    reservedForRequestId: 'req_other',
  },
  {
    volunteerId: 'vol_no_location',
    name: 'No Location',
    region: 'Delhi',
    availability: 'AVAILABLE',
  },
];

function setup({
  requestStatus = 'PENDING_APPROVAL',
  stock = { ngo_near: 10, ngo_far: 10, ngo_low_stock: 1 },
  reserveFailure = null,
  availableVolunteers = volunteers,
} = {}) {
  const requests = createRequestStore([{ ...request, status: requestStatus }]);
  const assignments = createAssignmentStore();
  const volunteersRepo = createVolunteerStore(availableVolunteers);
  const reserveCalls = [];
  const releaseCalls = [];
  const notifications = [];

  const inventoryService = {
    async getItem(ngoId) {
      const availableQuantity = stock[ngoId] ?? 0;
      return { ngoId, category: 'BLANKETS', availableQuantity };
    },
    async reserve(ngoId, category, quantity, meta) {
      reserveCalls.push({ ngoId, category, quantity, meta });
      if (reserveFailure?.(ngoId, quantity)) return { ok: false };
      return { ok: true };
    },
    async release(ngoId, category, quantity, meta) {
      releaseCalls.push({ ngoId, category, quantity, meta });
      return { ok: true };
    },
    async fulfill() {
      return { ok: true };
    },
  };

  const serviceClient = {
    async getNearbyNgos() {
      return Object.values(ngos);
    },
    async getNgo(ngoId) {
      if (!ngos[ngoId]) throw new Error('not found');
      return ngos[ngoId];
    },
    async getVolunteers() {
      return availableVolunteers;
    },
  };

  const matching = {
    async validate(_request, { ngoId }) {
      return { valid: true, checks: [], ngo: ngos[ngoId] };
    },
  };

  const assignmentService = createAssignmentService({
    config: {},
    repositories: { requests, assignments },
    publicS3: {},
    events: { publishNotification: async (body) => notifications.push(body) },
    logger: { info() {}, warn() {}, error() {} },
    inventoryService,
    volunteers: volunteersRepo,
  });

  const approvalService = createApprovalService({
    repositories: {
      requests,
      recommendations: { updateStatus: async () => ({}) },
    },
    matching,
    inventoryService,
    assignmentService,
    volunteers: volunteersRepo,
    events: {
      publishNotification: async (body) => notifications.push(body),
      publishWorkflowEvent: async () => true,
    },
    logger: { info() {}, warn() {}, error() {} },
  });

  const autoDispatch = createAutoDispatchService({
    config: { autoDispatchNgoRadiusKm: 100 },
    repositories: { requests, assignments },
    serviceClient,
    inventoryService,
    approvalService,
    logger: { info() {}, warn() {}, error() {} },
  });

  return {
    autoDispatch,
    approvalService,
    assignmentService,
    requests,
    assignments,
    volunteers: volunteersRepo,
    inventoryService,
    reserveCalls,
    releaseCalls,
    notifications,
  };
}

test('auto-dispatch selects the nearest stocked NGO and nearest available volunteer', async () => {
  const ctx = setup();
  const result = await ctx.autoDispatch.autoAssign({
    requestId: 'req_auto',
    actorId: 'usr_admin',
  });

  assert.equal(result.selection.ngoId, 'ngo_near');
  assert.equal(result.selection.volunteerId, 'vol_near');
  assert.equal(result.assignment.volunteerId, 'vol_near');
  assert.equal(result.assignment.ngoId, 'ngo_near');
  assert.equal(ctx.requests.items.get('req_auto').status, 'ASSIGNED');
  assert.equal(ctx.reserveCalls.length, 1);
  assert.equal(ctx.reserveCalls[0].ngoId, 'ngo_near');
  assert.equal(ctx.volunteers.items.get('vol_near').reservedForRequestId, 'req_auto');
  assert.equal(
    ctx.volunteers.items.get('vol_near').reservationId,
    result.assignment.volunteerReservationId,
  );
  assert.equal(ctx.assignments.items.size, 1);
});

test('auto-dispatch keeps an explicitly scoped NGO and ranks volunteers to its pickup', async () => {
  const ctx = setup();
  const result = await ctx.autoDispatch.autoAssign({
    requestId: 'req_auto',
    ngoId: 'ngo_far',
    actorId: 'usr_ngo',
  });

  assert.equal(result.selection.ngoId, 'ngo_far');
  assert.equal(result.selection.volunteerId, 'vol_far');
  assert.equal(result.assignment.ngoId, 'ngo_far');
});

test('auto-dispatch retries the next volunteer and releases stock after a reservation race', async () => {
  const ctx = setup();
  const originalReserve = ctx.volunteers.reserveForRequest.bind(ctx.volunteers);
  let failedOnce = false;
  ctx.volunteers.reserveForRequest = async (...args) => {
    if (!failedOnce && args[0] === 'vol_near') {
      failedOnce = true;
      return { ok: false, volunteer: null };
    }
    return originalReserve(...args);
  };

  const result = await ctx.autoDispatch.autoAssign({
    requestId: 'req_auto',
    actorId: 'usr_admin',
  });

  assert.equal(result.selection.volunteerId, 'vol_far');
  assert.equal(ctx.requests.items.get('req_auto').status, 'ASSIGNED');
  assert.equal(ctx.reserveCalls.length, 2);
  assert.equal(ctx.releaseCalls.length, 1);
  assert.equal(ctx.releaseCalls[0].ngoId, 'ngo_near');
  assert.equal(ctx.volunteers.items.get('vol_far').reservedForRequestId, 'req_auto');
  assert.equal(ctx.volunteers.items.get('vol_near').reservedForRequestId, undefined);
});

test('auto-dispatch leaves the request pending when no eligible NGO has stock', async () => {
  const ctx = setup({ stock: { ngo_near: 1, ngo_far: 1, ngo_low_stock: 1 } });
  await assert.rejects(
    () => ctx.autoDispatch.autoAssign({ requestId: 'req_auto', actorId: 'usr_admin' }),
    (err) => err.status === 422 && err.code === 'NO_ELIGIBLE_NGO',
  );
  assert.equal(ctx.requests.items.get('req_auto').status, 'PENDING_APPROVAL');
  assert.equal(ctx.reserveCalls.length, 0);
  assert.equal(ctx.assignments.items.size, 0);
});

test('auto-dispatch leaves the request pending when no available volunteer has coordinates', async () => {
  const ctx = setup({
    availableVolunteers: [
      { ...volunteers[2] },
      { ...volunteers[3] },
      { ...volunteers[4] },
    ],
  });
  await assert.rejects(
    () => ctx.autoDispatch.autoAssign({ requestId: 'req_auto', actorId: 'usr_admin' }),
    (err) => err.status === 422 && err.code === 'NO_ELIGIBLE_VOLUNTEER',
  );
  assert.equal(ctx.requests.items.get('req_auto').status, 'PENDING_APPROVAL');
  assert.equal(ctx.reserveCalls.length, 0);
});

test('auto-dispatch rejects a missing request location before selecting a volunteer', async () => {
  const ctx = setup({ requestStatus: 'PENDING_APPROVAL' });
  const requestItem = ctx.requests.items.get('req_auto');
  requestItem.latitude = undefined;
  requestItem.longitude = undefined;
  await assert.rejects(
    () => ctx.autoDispatch.autoAssign({ requestId: 'req_auto', ngoId: 'ngo_near', actorId: 'usr_ngo' }),
    (err) => err.status === 422 && err.code === 'REQUEST_LOCATION_REQUIRED',
  );
  assert.equal(ctx.reserveCalls.length, 0);
});

test('auto-dispatch validates an explicitly scoped NGO before looking up volunteers', async () => {
  const ctx = setup();
  await assert.rejects(
    () => ctx.autoDispatch.autoAssign({ requestId: 'req_auto', ngoId: 'ngo_pending', actorId: 'usr_admin' }),
    (err) => err.status === 422 && err.code === 'NGO_NOT_ELIGIBLE',
  );
  await assert.rejects(
    () => ctx.autoDispatch.autoAssign({ requestId: 'req_auto', ngoId: 'ngo_low_stock', actorId: 'usr_admin' }),
    (err) => err.status === 409 && err.code === 'INSUFFICIENT_STOCK',
  );
  assert.equal(ctx.reserveCalls.length, 0);
});

test('auto-dispatch fails closed when active assignment lookup is unavailable', async () => {
  const ctx = setup();
  ctx.assignments.queryByStatus = async () => {
    throw new Error('assignment lookup unavailable');
  };
  await assert.rejects(
    () => ctx.autoDispatch.autoAssign({ requestId: 'req_auto', actorId: 'usr_admin' }),
    (err) => err.status === 502 && err.code === 'ASSIGNMENT_LOOKUP_FAILED',
  );
  assert.equal(ctx.requests.items.get('req_auto').status, 'PENDING_APPROVAL');
  assert.equal(ctx.reserveCalls.length, 0);
});

test('approval releases stock and the volunteer reservation when assignment persistence fails', async () => {
  const ctx = setup();
  const failingAssignmentService = {
    async create() {
      throw new Error('assignment write failed');
    },
  };
  const approvals = createApprovalService({
    repositories: {
      requests: ctx.requests,
      recommendations: { updateStatus: async () => ({}) },
    },
    matching: { validate: async () => ({ valid: true, checks: [], ngo: ngos.ngo_near }) },
    inventoryService: ctx.inventoryService,
    assignmentService: failingAssignmentService,
    volunteers: ctx.volunteers,
    events: {
      publishNotification: async () => true,
      publishWorkflowEvent: async () => true,
    },
    logger: { info() {}, warn() {}, error() {} },
  });

  await assert.rejects(
    () => approvals.approve({
      requestId: 'req_auto',
      ngoId: 'ngo_near',
      volunteerId: 'vol_near',
      actorId: 'usr_admin',
    }),
    /assignment write failed/,
  );
  assert.equal(ctx.requests.items.get('req_auto').status, 'PENDING_APPROVAL');
  assert.equal(ctx.reserveCalls.length, 1);
  assert.equal(ctx.releaseCalls.length, 1);
  assert.equal(ctx.volunteers.items.get('vol_near').reservedForRequestId, undefined);
});

test('delivery and cancellation release the volunteer reservation', async () => {
  for (const status of ['DELIVERED', 'CANCELLED']) {
    const ctx = setup();
    const result = await ctx.autoDispatch.autoAssign({
      requestId: 'req_auto',
      actorId: 'usr_admin',
    });
    assert.equal(ctx.volunteers.items.get('vol_near').reservedForRequestId, 'req_auto');

    if (status === 'DELIVERED') {
      await ctx.assignmentService.updateStatus(result.assignment.assignmentId, 'PICKED_UP', { userId: 'vol_near', role: 'VOLUNTEER' });
      await ctx.assignmentService.updateStatus(result.assignment.assignmentId, 'IN_TRANSIT', { userId: 'vol_near', role: 'VOLUNTEER' });
    }
    await ctx.assignmentService.updateStatus(result.assignment.assignmentId, status, { userId: 'vol_near', role: 'VOLUNTEER' });
    assert.equal(ctx.volunteers.items.get('vol_near').reservedForRequestId, undefined);
    assert.equal(ctx.volunteers.items.get('vol_near').reservationId, undefined);
  }
});

test('admin auto-assignment is scoped for NGOs and audited', async () => {
  const calls = [];
  const logs = [];
  let recommendationRows = [{ ngoId: 'ngo_near' }];
  const service = createAdminService({
    config: { buckets: { auditReports: 'warmthos-storage', ngoDocuments: 'warmthos-storage' }, presignExpiresSec: 60 },
    auditRepo: { list: async () => [], log: async (entry) => { logs.push(entry); return entry; } },
    s3: { send: async () => ({}) },
    publicS3: { send: async () => ({}) },
    events: { publishNotification: async () => true },
    logger: { info() {}, warn() {}, error() {} },
    authService: { getNgo: async () => ({}), listNgos: async () => [] },
    reliefServices: {
      requestService: { listByStatus: async () => [] },
      recommendationService: { listByRequest: async () => recommendationRows },
      approvalService: { approve: async () => ({}) },
      inventoryService: { regionalSummary: async () => ({ totals: {}, items: [] }) },
      autoDispatchService: {
        async autoAssign(input) {
          calls.push(input);
          return {
            assignment: { assignmentId: 'asg_auto' },
            selection: { ngoId: 'ngo_near', volunteerId: 'vol_near', ngoDistanceKm: 1.2, volunteerDistanceKm: 0.4 },
          };
        },
      },
    },
  });

  const adminResult = await service.autoAssign(
    { requestId: 'req_auto' },
    { userId: 'usr_admin', role: 'ADMIN', ngoIds: [] },
  );
  assert.equal(adminResult.assignment.assignmentId, 'asg_auto');
  assert.equal(calls[0].ngoId, null);
  assert.equal(logs[0].action, 'REQUEST_AUTO_ASSIGNED');

  await assert.rejects(
    () => service.autoAssign(
      { requestId: 'req_auto', ngoId: 'ngo_near' },
      { userId: 'usr_ngo', role: 'NGO', ngoIds: ['ngo_other'] },
    ),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  await assert.rejects(
    () => service.autoAssign(
      { requestId: 'req_auto', ngoId: 'ngo_other' },
      { userId: 'usr_ngo', role: 'NGO', ngoIds: ['ngo_other', 'ngo_near'] },
    ),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  recommendationRows = [];
  await assert.rejects(
    () => service.autoAssign(
      { requestId: 'req_auto', ngoId: 'ngo_near' },
      { userId: 'usr_ngo', role: 'NGO', ngoIds: ['ngo_near'] },
    ),
    (err) => err.status === 403 && err.code === 'FORBIDDEN',
  );
  assert.equal(calls.length, 1);
});
