import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { haversineKm } from '../lib/geo.js';
import { registerSchema } from '../validators/authValidator.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

test('password hashing round-trips and rejects bad passwords', () => {
  const stored = hashPassword('s3cret-pass');
  assert.equal(verifyPassword('s3cret-pass', stored), true);
  assert.equal(verifyPassword('wrong', stored), false);
  assert.equal(verifyPassword('x', undefined), false);
});

test('haversine distance is computed and guarded', () => {
  const d = haversineKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 });
  assert.ok(d > 110 && d < 112);
  assert.equal(haversineKm({}, {}), null);
});

test('register schema rejects weak input', () => {
  assert.equal(registerSchema.safeParse({ email: 'bad', password: 'x' }).success, false);
  const ok = registerSchema.safeParse({ email: 'a@b.com', password: '12345678', name: 'A' });
  assert.equal(ok.success, true);
  assert.equal(ok.data.role, 'CITIZEN');
});

test('auth http: health, register, identity guard, internal secret', async () => {
  const fakeService = {
    async registerUser(input) {
      return { user: { userId: 'usr_1', email: input.email, role: 'CITIZEN' }, token: 'tok' };
    },
    async getProfile(userId) {
      return { userId, email: 'a@b.com', role: 'CITIZEN' };
    },
    async findNearbyNgos() {
      return [{ ngoId: 'ngo_1', distanceKm: 1.2 }];
    },
  };

  const { app } = createApp({
    config: { nodeEnv: 'test', internalServiceSecret: 'test-internal', jwtSecret: 'x' },
    service: fakeService,
  });
  const { server, url } = await listen(app);

  try {
    const health = await fetch(`${url}/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).service, 'auth');

    const reg = await fetch(`${url}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com', password: '12345678', name: 'A' }),
    });
    assert.equal(reg.status, 201);
    assert.equal((await reg.json()).token, 'tok');

    const noIdentity = await fetch(`${url}/api/auth/me`);
    assert.equal(noIdentity.status, 401);

    const withIdentity = await fetch(`${url}/api/auth/me`, { headers: { 'x-user-id': 'usr_1' } });
    assert.equal(withIdentity.status, 200);
    assert.equal((await withIdentity.json()).user.userId, 'usr_1');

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
