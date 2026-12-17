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
  const { app } = createApp({ config: { nodeEnv:'test' }, service, ddb:{}, sqs:{}, sns:{}, notificationRepo:{}, idempotencyRepo:{} });
  const { server, url } = await listen(app);
  try {
    const h = await fetch(`${url}/health`); assert.equal((await h.json()).service,'notification');
    const a = await fetch(`${url}/api/notifications/internal/publish`, { method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({ eventId:'evt_1', recipientId:'usr_1', event:'TEST', message:'hi' }) });
    assert.equal(a.status, 202);
    const b = await fetch(`${url}/api/notifications/internal/publish`, { method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({ eventId:'evt_1', recipientId:'usr_1', event:'TEST', message:'hi' }) });
    assert.equal(b.status, 202);
    const list = await (await fetch(`${url}/api/notifications`, { headers: { 'x-user-id':'usr_1' } })).json();
    assert.equal(list.notifications.length, 1);
  } finally { server.close(); }
});
