import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.js';
import { createNotificationService } from '../services/notificationService.js';
function listen(app){ return new Promise(r=>{ const s=app.listen(0,'127.0.0.1',()=>r({server:s,url:`http://127.0.0.1:${s.address().port}`})); }); }

test('notification service health and idempotent handling', async () => {
  const store = []; const seen = new Set();
  const service = {
    list: async (uid)=> store.filter(x=>x.recipientId===uid),
    markRead: async (uid,id)=> ({ recipientId:uid, notificationId:id, read:true }),
    handleMessage: async (body, id) => { const key=body.eventId||id; if(seen.has(key)) return 'DUPLICATE'; seen.add(key); store.push({ recipientId: body.recipientId, event: body.event }); return 'OK'; },
    start: ()=>{}, stop: ()=>{}
  };
  const { app } = createApp({ config: { nodeEnv:'test', internalServiceSecret:'s' }, service, ddb:{}, sqs:{}, notificationRepo:{}, idempotencyRepo:{} });
  const { server, url } = await listen(app);
  try {
    const h = await fetch(`${url}/health`); assert.equal((await h.json()).service,'notification');
    const a = await fetch(`${url}/api/notifications/internal/publish`, { method:'POST', headers:{'content-type':'application/json','x-internal-secret':'s'}, body: JSON.stringify({ eventId:'evt_1', recipientId:'usr_1', event:'TEST', message:'hi' }) });
    assert.equal(a.status, 202);
    const b = await fetch(`${url}/api/notifications/internal/publish`, { method:'POST', headers:{'content-type':'application/json','x-internal-secret':'s'}, body: JSON.stringify({ eventId:'evt_1', recipientId:'usr_1', event:'TEST', message:'hi' }) });
    assert.equal(b.status, 202);
    const list = await (await fetch(`${url}/api/notifications`, { headers: { 'x-user-id':'usr_1' } })).json();
    assert.equal(list.notifications.length, 1);
  } finally { server.close(); }
});

test('notification preferences endpoint stores safe preference flags', async () => {
  let saved;
  const service = {
    list: async()=> [],
    markRead: async()=> ({}),
    setPreferences: async (_uid, prefs)=> { saved=prefs; return prefs; },
  };
  const { app } = createApp({ config:{ nodeEnv:'test', internalServiceSecret:'s' }, service, ddb:{}, sqs:{}, notificationRepo:{}, idempotencyRepo:{} });
  const { server, url } = await listen(app);
  try {
    const resp = await fetch(`${url}/api/notifications/preferences`, { method:'POST', headers:{ 'content-type':'application/json', 'x-user-id':'usr_1' }, body: JSON.stringify({ inApp:false }) });
    assert.equal(resp.status, 200);
    assert.deepEqual(saved, { inApp:false });
    const body = await resp.json();
    assert.deepEqual(body.preferences, { inApp:false });
  } finally { server.close(); }
});

function serviceHarness({ preferences = {}, eventRouting = {}, created = [], released = [] } = {}) {
  const logger = { info(){}, warn(){}, error(){} };
  const notificationRepo = {
    getPreferences: async () => preferences,
    create: async (item) => { const record = { ...item, notificationId:'ntf_1', read:false, createdAt:new Date().toISOString() }; created.push(record); return record; },
    listForRecipient: async () => [],
    markRead: async (recipientId, notificationId) => ({ recipientId, notificationId, read:true }),
    setPreferences: async (_userId, prefs) => prefs,
  };
  const idempotencyRepo = { claim: async () => true, release: async (eventId) => { released.push(eventId); } };
  const service = createNotificationService({
    config: { nodeEnv:'test', eventRouting, queues:{}, pollIntervalMs:1 },
    ddb: {}, sqs: {}, notificationRepo, idempotencyRepo, logger,
  });
  return { service, created, released, notificationRepo, idempotencyRepo };
}

test('notification preferences filter in-app records per recipient', async () => {
  const created = [];
  const { service } = serviceHarness({ created, preferences:{ inApp:true } });
  await service.handleMessage({ eventId:'prefs_1', event:'REQUEST_APPROVED', recipientId:'usr_1', message:'approved' }, 'msg_1');
  assert.equal(created.length, 1);

  created.length = 0;
  const off = serviceHarness({ created, preferences:{ inApp:false } });
  await off.service.handleMessage({ eventId:'prefs_2', event:'REQUEST_APPROVED', recipientId:'usr_1' }, 'msg_2');
  assert.equal(created.length, 0);
});

test('in-app notifications are created when preference is on', async () => {
  const created = [];
  const { service } = serviceHarness({ created, preferences:{ inApp:true } });
  await service.handleMessage({ eventId:'inapp_1', event:'NOTIFICATION', recipientId:'usr_1' }, 'm1');
  assert.equal(created.length, 1); assert.equal(created[0].channel, 'IN_APP');
});

test('event routing restricts in-app records per event type', async () => {
  const created = [];
  const { service } = serviceHarness({
    created, preferences:{ inApp:true },
    eventRouting:{ REQUEST_SUBMITTED:['inApp'], REQUEST_REJECTED:[], REQUEST_APPROVED:false, LOW_INVENTORY:{ inApp:false }, NOTIFICATION:true },
  });
  await service.handleMessage({ eventId:'route_1', event:'REQUEST_SUBMITTED', recipientId:'usr_1' }, 'm1');
  assert.equal(created.length, 1); assert.deepEqual(created[0].channels, ['inApp']);

  created.length = 0;
  await service.handleMessage({ eventId:'route_2', event:'REQUEST_REJECTED', recipientId:'usr_1' }, 'm2');
  assert.equal(created.length, 0);

  created.length = 0;
  await service.handleMessage({ eventId:'route_3', event:'REQUEST_APPROVED', recipientId:'usr_1' }, 'm3');
  assert.equal(created.length, 0);

  created.length = 0;
  await service.handleMessage({ eventId:'route_4', event:'LOW_INVENTORY', recipientId:'ngo_1' }, 'm4');
  assert.equal(created.length, 0);

  created.length = 0;
  await service.handleMessage({ eventId:'route_5', event:'NOTIFICATION', recipientId:'usr_1' }, 'm5');
  assert.equal(created.length, 1);
});

test('failed claimed events release idempotency for retry', async () => {
  const released = [];
  const { service, notificationRepo } = serviceHarness({ released });
  notificationRepo.create = async () => { throw new Error('boom'); };
  await assert.rejects(service.handleMessage({ eventId:'retry_1', event:'REQUEST_SUBMITTED', recipientId:'usr_1' }, 'm1'), /boom/);
  assert.deepEqual(released, ['retry_1']);
});

test('list applies final ordering + limit across merged recipients', async () => {
  const { service, notificationRepo } = serviceHarness();
  notificationRepo.listForRecipient = async (recipientId) => recipientId === 'usr_1'
    ? [{ notificationId:'a', createdAt:'2026-01-01T00:00:00Z' }, { notificationId:'d', createdAt:'2026-01-04T00:00:00Z' }]
    : [{ notificationId:'b', createdAt:'2026-01-02T00:00:00Z' }, { notificationId:'c', createdAt:'2026-01-03T00:00:00Z' }];
  const result = await service.list('usr_1', ['admins'], 3);
  assert.deepEqual(result.map((n) => n.notificationId), ['d', 'c', 'b']);
});

test('setPreferences sanitizes only safe boolean preference flags', async () => {
  let saved;
  const { service, notificationRepo } = serviceHarness({ preferences:{ inApp:true, other:'x' } });
  notificationRepo.setPreferences = async (_userId, prefs) => { saved=prefs; return prefs; };
  await service.setPreferences('usr_1', { inApp:false, admin:true });
  assert.deepEqual(saved, { inApp:false });
});
