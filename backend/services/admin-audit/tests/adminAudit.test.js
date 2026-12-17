import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.js';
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
