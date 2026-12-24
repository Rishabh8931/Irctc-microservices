import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.ts';
import { createGatewayAuthMiddleware } from '../src/middleware/auth.middleware.ts';

async function listen(server: http.Server): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Expected TCP server address');
  }
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server: http.Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

test('API gateway serves /health, returns 404, enforces auth middleware, and proxies to upstream services', async () => {
  let receivedRequest: {
    method?: string;
    url?: string;
    requestId?: string | string[];
    userId?: string | string[];
    body: string;
  } | undefined;

  const upstream = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      receivedRequest = {
        method: req.method,
        url: req.url,
        requestId: req.headers['x-request-id'],
        userId: req.headers['x-user-id'],
        body: Buffer.concat(chunks).toString('utf8'),
      };
      res.setHeader('set-cookie', 'access_token=abc; HttpOnly');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, echoed: receivedRequest.body }));
    });
  });

  upstream.listen(0);
  const upstreamUrl = await listen(upstream);

  const testSecret = 'gateway-test-access-secret-at-least-32-chars';
  const app = createApp({
    authMiddleware: createGatewayAuthMiddleware(testSecret),
    routes: [
      {
        prefix: '/api/v1/auth',
        target: upstreamUrl,
        serviceName: 'mock-user-service',
        requiresAuth: false,
      },
      {
        prefix: '/api/v1/users',
        target: upstreamUrl,
        serviceName: 'mock-user-service',
        requiresAuth: true,
      },
    ],
  });

  const gateway = app.listen(0);
  const gatewayUrl = await listen(gateway);

  try {
    const healthRes = await fetch(`${gatewayUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.data.status, 'ok');
    assert.ok(healthRes.headers.get('x-request-id'));

    const notFoundRes = await fetch(`${gatewayUrl}/unknown-route`);
    assert.equal(notFoundRes.status, 404);
    assert.equal((await notFoundRes.json()).code, 'NOT_FOUND');

    // Public route proxies without auth
    const proxyRes = await fetch(`${gatewayUrl}/api/v1/auth/login?from=test`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-request-id': 'req-gw-123',
      },
      body: JSON.stringify({ email: 'ada@example.com' }),
    });
    assert.equal(proxyRes.status, 200);
    assert.match(proxyRes.headers.get('set-cookie') ?? '', /access_token=abc/);
    assert.equal(receivedRequest?.method, 'POST');
    assert.equal(receivedRequest?.url, '/api/v1/auth/login?from=test');
    assert.equal(receivedRequest?.requestId, 'req-gw-123');
    assert.equal(receivedRequest?.body, JSON.stringify({ email: 'ada@example.com' }));

    // Protected route rejects missing token
    const missingAuthRes = await fetch(`${gatewayUrl}/api/v1/users/profile`);
    assert.equal(missingAuthRes.status, 401);
    assert.equal((await missingAuthRes.json()).code, 'ACCESS_TOKEN_REQUIRED');

    // Protected route rejects invalid token
    const badAuthRes = await fetch(`${gatewayUrl}/api/v1/users/profile`, {
      headers: { cookie: 'access_token=invalid' },
    });
    assert.equal(badAuthRes.status, 401);
    assert.equal((await badAuthRes.json()).code, 'INVALID_ACCESS_TOKEN');

    // Protected route accepts valid JWT and forwards x-user-id upstream
    const validToken = jwt.sign(
      { userId: 'user-42', tokenType: 'access' },
      testSecret,
      { algorithm: 'HS256', subject: 'user-42', issuer: 'irctc-user-service', expiresIn: 60 },
    );
    const authedRes = await fetch(`${gatewayUrl}/api/v1/users/profile`, {
      headers: { authorization: `Bearer ${validToken}` },
    });
    assert.equal(authedRes.status, 200);
    assert.equal(receivedRequest?.userId, 'user-42');
  } finally {
    await Promise.all([closeServer(gateway), closeServer(upstream)]);
  }
});
