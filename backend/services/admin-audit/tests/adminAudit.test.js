import test from 'node:test';
import assert from 'node:assert/strict';
import { S3Client } from '@aws-sdk/client-s3';
import { createApp } from '../index.js';
import { createAdminService } from '../services/adminService.js';
function listen(app){ return new Promise(r=>{ const s=app.listen(0,'127.0.0.1',()=>r({server:s,url:`http://127.0.0.1:${s.address().port}`})); }); }

test('admin health and RBAC', async () => {
  const fake = { pendingNgos: async()=>[{ngoId:'ngo_1'}], pendingRecommendations: async()=>[], approve: async()=>({ok:true}), reject: async()=>({request:{id:'r'}}), overview: async()=>({pending:0,assigned:0,delivered:0}), listAudit: async()=>[], exportReport: async()=>({key:'k'}), verifyNgo: async()=>({ngoId:'ngo_1',verificationStatus:'VERIFIED'}) };
  const { app } = createApp({ config: { nodeEnv:'test', internalServiceSecret:'s' }, service: fake, ddb:{}, s3:{}, publicS3:{}, sqs:{}, sfn:{}, auditRepo: { list: async()=>[], log: async()=>({}) } });
  const { server, url } = await listen(app);
  try {
    const h = await fetch(`${url}/health`); assert.equal((await h.json()).service,'admin-audit');
    const noUser = await fetch(`${url}/api/admin/operations/overview`); assert.equal(noUser.status, 401);
    const wrongRole = await fetch(`${url}/api/admin/operations/overview`, { headers: { 'x-user-id':'u1','x-user-role':'CITIZEN' } }); assert.equal(wrongRole.status, 403);
    const ok = await fetch(`${url}/api/admin/operations/overview`, { headers: { 'x-user-id':'u1','x-user-role':'ADMIN' } }); assert.equal(ok.status, 200);
    const pending = await fetch(`${url}/api/admin/ngos/pending`, { headers: { 'x-user-id':'u1','x-user-role':'ADMIN' } }); assert.equal((await pending.json()).ngos.length, 1);
  } finally { server.close(); }
});

function serviceDeps(overrides = {}) {
  return {
    config: { services: { auth:'http://auth', relief:'http://relief' }, buckets: { auditReports:'warmthos-audit-reports' }, presignExpiresSec:60, queues:{}, ...overrides.config },
    auditRepo: { list: async()=>[], log: async()=>({}), ...overrides.auditRepo },
    s3: overrides.s3 || { send: async()=>({}) },
    publicS3: overrides.publicS3 || new S3Client({ region:'us-east-1', credentials:{ accessKeyId:'test', secretAccessKey:'test' } }),
    sqs: overrides.sqs || { send: async()=>({}) },
    sfn: overrides.sfn || { send: async()=>({}) },
    logger: { warn() {}, info() {}, error() {} },
  };
}

test('audit export writes immutable JSON + CSV reports with presigned downloads', async () => {
  const puts = [];
  const logs = [{ auditId:'aud_1', createdAt:'2026-01-01T00:00:00.000Z', actorId:'admin,one', message:'Said "hello"', nested:{ ok:true } }];
  const service = createAdminService(serviceDeps({ auditRepo: { list: async()=>logs }, s3: { send: async(cmd)=> { puts.push(cmd.input); return {}; } } }));
  const result = await service.exportReport({ userId:'admin_1', role:'ADMIN' });
  const jsonPut = puts.find((p)=>p.ContentType==='application/json');
  const csvPut = puts.find((p)=>p.ContentType==='text/csv');
  assert.ok(jsonPut); assert.ok(csvPut);
  assert.ok(result.downloads.json); assert.ok(result.downloads.csv); assert.ok(result.downloadUrl);
  assert.match(csvPut.Body, /"admin,one"/);
  assert.match(csvPut.Body, /"Said ""hello"""/);
  const parsedJson = JSON.parse(jsonPut.Body);
  assert.equal(parsedJson.count, 1); assert.equal(parsedJson.logs[0].auditId, 'aud_1');
});

test('SendTaskSuccess / SendTaskFailure callbacks are emitted when task token is present', async () => {
  const sent = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async()=> ({ ok:true, status:200, json: async()=>({ request:{}, assignment:{ assignmentId:'asg_1' } }) });
  try {
    const sfn = { send: async(cmd)=> { sent.push({ name: cmd.constructor.name, input: cmd.input }); return {}; } };
    const service = createAdminService(serviceDeps({ sfn }));
    await service.approve({ requestId:'req_1', ngoId:'ngo_1', volunteerId:'vol_1', taskToken:'token_1' }, { userId:'admin_1', role:'ADMIN', ngoIds:[] });
    await service.reject({ requestId:'req_2', reason:'no', taskToken:'token_2' }, { userId:'admin_1', role:'ADMIN', ngoIds:[] });
    assert.ok(sent.find((s)=>s.name==='SendTaskSuccessCommand' && s.input.taskToken==='token_1'));
    assert.ok(sent.find((s)=>s.name==='SendTaskFailureCommand' && s.input.taskToken==='token_2'));
  } finally { globalThis.fetch = originalFetch; }
});

test('authorized NGO scope is enforced', async () => {
  const service = createAdminService(serviceDeps());
  await assert.rejects(
    service.approve({ requestId:'req_1', ngoId:'ngo_2', volunteerId:'vol_1' }, { userId:'u1', role:'NGO', ngoIds:['ngo_1'] }),
    (err)=> err.status===403,
  );
});

test('approve with taskToken delegates to workflow exactly once (no duplicate reserve)', async () => {
  const fetched = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => { fetched.push({ url: String(url), method: opts.method || 'GET' }); return { ok: true, status: 200, json: async () => ({}) }; };
  try {
    const sent = [];
    const sfn = { send: async (cmd) => { sent.push({ name: cmd.constructor.name, input: cmd.input }); return {}; } };
    const service = createAdminService(serviceDeps({ sfn }));
    const result = await service.approve({ requestId: 'req_1', ngoId: 'ngo_1', volunteerId: 'vol_1', taskToken: 'tok_1' }, { userId: 'admin', role: 'ADMIN', ngoIds: [] });
    assert.equal(result.delegatedToWorkflow, true);
    const approveCall = fetched.find((f) => f.method === 'POST' && f.url.includes('/internal/relief/approve'));
    assert.equal(approveCall, undefined);
    const success = sent.find((s) => s.name === 'SendTaskSuccessCommand' && s.input.taskToken === 'tok_1');
    assert.ok(success);
    assert.deepEqual(JSON.parse(success.input.output).ngoId, 'ngo_1');
  } finally { globalThis.fetch = originalFetch; }
});

test('approve resolves a server-stored task token when the client omits it', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/internal/relief/requests/req_1')) {
      return { ok: true, status: 200, json: async () => ({ request: { requestId: 'req_1', aiRecommendation: { taskToken: 'stored_tok' } } }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  try {
    const sent = [];
    const sfn = { send: async (cmd) => { sent.push({ name: cmd.constructor.name, input: cmd.input }); return {}; } };
    const service = createAdminService(serviceDeps({ sfn }));
    const result = await service.approve({ requestId: 'req_1', ngoId: 'ngo_1', volunteerId: 'vol_1' }, { userId: 'admin', role: 'ADMIN', ngoIds: [] });
    assert.equal(result.delegatedToWorkflow, true);
    assert.ok(sent.find((s) => s.name === 'SendTaskSuccessCommand' && s.input.taskToken === 'stored_tok'));
  } finally { globalThis.fetch = originalFetch; }
});

test('relief validation failure details propagate to the caller', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/internal/relief/requests/')) {
      return { ok: true, status: 200, json: async () => ({ request: {} }) };
    }
    return { ok: false, status: 422, json: async () => ({ error: { code: 'VALIDATION_FAILED', message: 'Backend validation failed', details: [{ name: 'inventory_sufficient', passed: false }] } }) };
  };
  try {
    const service = createAdminService(serviceDeps());
    await assert.rejects(
      service.approve({ requestId: 'req_1', ngoId: 'ngo_1', volunteerId: 'vol_1' }, { userId: 'admin', role: 'ADMIN', ngoIds: [] }),
      (err) => err.status === 422 && Array.isArray(err.details) && err.details[0].name === 'inventory_sufficient',
    );
  } finally { globalThis.fetch = originalFetch; }
});

test('overview returns rich KPIs across requests, NGOs, and inventory', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/internal/auth/ngos?status=PENDING')) return { ok: true, status: 200, json: async () => ({ ngos: [{ ngoId: 'n1' }] }) };
    if (u.includes('/internal/auth/ngos?status=VERIFIED')) return { ok: true, status: 200, json: async () => ({ ngos: [{}, {}] }) };
    if (u.includes('/internal/relief/inventory/summary/regional')) return { ok: true, status: 200, json: async () => ({ totals: { FOOD: { available: 3 } }, items: [{ ngoId: 'n1', category: 'FOOD', region: 'Delhi', availableQuantity: 1, reservedQuantity: 0 }] }) };
    if (u.includes('/internal/relief/requests?status=')) {
      const status = u.split('status=')[1];
      const requests = status === 'PENDING_APPROVAL' ? [{ requestId: 'a' }, { requestId: 'b' }] : (status === 'DELIVERED' ? [{ requestId: 'c' }] : []);
      return { ok: true, status: 200, json: async () => ({ requests }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  try {
    const service = createAdminService(serviceDeps({ auditRepo: { list: async () => [{ auditId: 'x' }], log: async () => ({}) } }));
    const overview = await service.overview();
    assert.equal(overview.pending, 2);
    assert.equal(overview.delivered, 1);
    assert.equal(overview.pendingNgos, 1);
    assert.equal(overview.verifiedNgos, 2);
    assert.equal(overview.lowStockCount, 1);
    assert.equal(overview.regionalDeficits[0].region, 'Delhi');
    assert.equal(overview.recentActivity.length, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('audit repository filters by action, actor, and entity', async () => {
  const { createAuditRepository } = await import('../repositories/auditRepository.js');
  const items = [
    { auditId: 'a', action: 'NGO_VERIFICATION', entityType: 'NGO', entityId: 'n1', actorId: 'u1', createdAt: '2026-01-01T00:00:00.000Z' },
    { auditId: 'b', action: 'REQUEST_APPROVED', entityType: 'RELIEF_REQUEST', entityId: 'r1', actorId: 'u2', createdAt: '2026-01-02T00:00:00.000Z' },
  ];
  const ddb = { send: async () => ({ Items: items }) };
  const repo = createAuditRepository({ config: { tables: { auditLogs: 't' } }, ddb });
  assert.equal((await repo.list({ action: 'NGO_VERIFICATION' })).length, 1);
  assert.equal((await repo.list({ actorId: 'u2' }))[0].auditId, 'b');
  assert.equal((await repo.list({ entityId: 'n1' }))[0].auditId, 'a');
  assert.equal((await repo.list({ entityType: 'NGO' })).length, 1);
});
