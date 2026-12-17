import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.js';
function listen(app){ return new Promise(r=>{ const s=app.listen(0,'127.0.0.1',()=>r({server:s,url:`http://127.0.0.1:${s.address().port}`})); }); }

test('notification service health and idempotent handling', async () => {
  const store = []; const seen = new Set();
  const service = {
    list: async (uid)=> store.filter(x=>x.recipientId===uid),
    markRead: async (uid,id)=> ({ recipientId:uid, notificationId:id, read:true }),
    handleMessage: async (body, id) => { const key=body.eventId||id; if(seen.has(key)) return 'DUPLICATE'; seen.add(key); store.push({ recipientId: body.recipientId, event: body.event }); return 'OK'; },
    start: ()=>{}, stop: ()=>{}
  };
  const { app } = createApp({ config: { nodeEnv:'test', internalServiceSecret:'s' }, service, ddb:{}, sqs:{}, sns:{}, notificationRepo:{}, idempotencyRepo:{} });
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
  const { app } = createApp({ config:{ nodeEnv:'test', internalServiceSecret:'s' }, service, ddb:{}, sqs:{}, sns:{}, notificationRepo:{}, idempotencyRepo:{} });
  const { server, url } = await listen(app);
  try {
    const resp = await fetch(`${url}/api/notifications/preferences`, { method:'POST', headers:{ 'content-type':'application/json', 'x-user-id':'usr_1' }, body: JSON.stringify({ email:false, sms:true, inApp:false }) });
    assert.equal(resp.status, 200);
    assert.deepEqual(saved, { email:false, sms:true, inApp:false });
    const body = await resp.json();
    assert.deepEqual(body.preferences, { email:false, sms:true, inApp:false });
  } finally { server.close(); }
});
