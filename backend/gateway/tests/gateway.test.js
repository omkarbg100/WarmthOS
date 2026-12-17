import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { SignJWT } from 'jose';
import { createApp } from '../index.js';

function listen(appOrServer) {
  return new Promise((resolve) => {
    const server = appOrServer.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

async function signToken(payload, secret) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(secret));
}

test('gateway health, auth, header stripping, proxying, and rate limit', async () => {
  const mockUpstream = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ status: 'ok' }));
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ url: req.url, headers: req.headers }));
  });
  const upstream = await listen(mockUpstream);

  const secret = 'test-gateway-secret';
  const { app, rateLimiter } = createApp({
    nodeEnv: 'test',
    jwtSecret: secret,
    internalServiceSecret: 'gw-internal',
    redisUrl: '',
    rateLimitWindowMs: 60000,
    rateLimitMax: 4,
    services: {
      auth: upstream.url,
      relief: upstream.url,
      ai: upstream.url,
      admin: upstream.url,
      notifications: upstream.url,
    },
  });
  const gw = await listen(app);

  try {
    // 1. Health check
    const health = await fetch(`${gw.url}/health`);
    assert.equal(health.status, 200);

    // 2. Reject missing token on protected route
    const unauth = await fetch(`${gw.url}/api/relief/requests`);
    assert.equal(unauth.status, 401);

    // 3. Strip spoofed headers & forward verified claims + full path
    const token = await signToken(
      { sub: 'usr_1', role: 'CITIZEN', email: 'a@b.com', ngoIds: ['ngo_1'] },
      secret,
    );
    const okRes = await fetch(`${gw.url}/api/relief/requests`, {
      headers: {
        authorization: `Bearer ${token}`,
        'x-user-id': 'spoofed',
        'x-internal-secret': 'spoofed',
      },
    });
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.url, '/api/relief/requests');
    assert.equal(body.headers['x-user-id'], 'usr_1');
    assert.equal(body.headers['x-user-role'], 'CITIZEN');
    assert.equal(body.headers['x-ngo-ids'], 'ngo_1');
    assert.equal(body.headers['x-internal-secret'], 'gw-internal');

    // 4. Aggregated services health
    const svcHealth = await fetch(`${gw.url}/api/health/services`);
    assert.equal(svcHealth.status, 200);
    const svcJson = await svcHealth.json();
    assert.equal(svcJson.services.relief.status, 'UP');

    // 5. Rate limit triggers on 5th /api call
    await fetch(`${gw.url}/api/relief/requests`);
    const limited = await fetch(`${gw.url}/api/relief/requests`);
    assert.equal(limited.status, 429);
  } finally {
    await rateLimiter.close();
    gw.server.close();
    upstream.server.close();
  }
});
