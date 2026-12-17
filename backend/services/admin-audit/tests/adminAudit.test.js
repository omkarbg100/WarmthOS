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
