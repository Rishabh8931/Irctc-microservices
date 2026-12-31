import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.ts';
import { createGatewayAuthMiddleware } from '../src/middleware/auth.middleware.ts';
import { CircuitBreaker, getCircuitBreaker } from '../src/services/proxy.ts';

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

test('CircuitBreaker transitions close -> open -> half_close -> close and handles probe failure', () => {
  const breaker = new CircuitBreaker({
    serviceName: 'unit-test-service',
    threshold: 2,
    timeout: 1_000,
  });

  assert.equal(breaker.state, 'close');
  assert.equal(breaker.failureCount, 0);
  assert.equal(breaker.canRequest(100), true);

  breaker.onFailure(100);
  assert.equal(breaker.state, 'close');
  assert.equal(breaker.failureCount, 1);

  breaker.onFailure(200);
  assert.equal(breaker.state, 'open');
  assert.equal(breaker.failureCount, 2);
  assert.equal(breaker.canRequest(500), false);

  // After cooldown timeout, one probe is allowed in half_close state.
  assert.equal(breaker.canRequest(1_200), true);
  assert.equal(breaker.state, 'half_close');
  assert.equal(breaker.canRequest(1_201), false);

  // If probe fails, circuit re-opens immediately.
  breaker.onFailure(1_300);
  assert.equal(breaker.state, 'open');
  assert.equal(breaker.canRequest(1_500), false);

  // Second cooldown -> probe succeeds -> closes and resets failureCount.
  assert.equal(breaker.canRequest(2_300), true);
  assert.equal(breaker.state, 'half_close');
  breaker.onSuccess();
  assert.equal(breaker.state, 'close');
  assert.equal(breaker.failureCount, 0);
});

test('CircuitBreaker.execute manages open/503, ignored errors, and half_close recovery', async () => {
  const breaker = new CircuitBreaker({
    serviceName: 'execute-test-service',
    threshold: 2,
    timeout: 1_000,
  });

  const ok = await breaker.execute(async () => 'ok');
  assert.equal(ok, 'ok');
  assert.equal(breaker.state, 'close');

  // Trip the breaker with 2 counted failures.
  await assert.rejects(
    () =>
      breaker.execute(async () => {
        throw new Error('upstream 500');
      }),
    /upstream 500/,
  );
  await assert.rejects(
    () =>
      breaker.execute(async () => {
        throw new Error('upstream 503');
      }),
    /upstream 503/,
  );
  assert.equal(breaker.state, 'open');

  // Fast-fail with 503 SERVICE_UNAVAILABLE while open.
  await assert.rejects(
    () => breaker.execute(async () => 'never-runs', { now: Date.now() }),
    (err: unknown) =>
      err instanceof Error &&
      'statusCode' in err &&
      'code' in err &&
      (err as { statusCode: number; code: string }).statusCode === 503 &&
      (err as { statusCode: number; code: string }).code === 'SERVICE_UNAVAILABLE',
  );

  // Move past cooldown into half_close, ignore a client-abort error, and confirm probe slot frees up.
  const afterCooldown = Date.now() + 1_100;
  await assert.rejects(
    () =>
      breaker.execute(
        async () => {
          throw new Error('client aborted');
        },
        { now: afterCooldown, shouldCountFailure: () => false },
      ),
    /client aborted/,
  );
  assert.equal(breaker.state, 'half_close');

  // Next probe succeeds and closes the circuit.
  const recovered = await breaker.execute(async () => 'recovered', { now: afterCooldown });
  assert.equal(recovered, 'recovered');
  assert.equal(breaker.state, 'close');
  assert.equal(breaker.failureCount, 0);
});

test('API gateway serves /health, returns 404, enforces auth middleware, and proxies to upstream services', async () => {
  let receivedRequest: {
    method?: string;
    url?: string;
    requestId?: string | string[];
    userId?: string | string[];
    userRole?: string | string[];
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
        userRole: req.headers['x-user-role'],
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
      {
        prefix: '/admins',
        target: upstreamUrl,
        serviceName: 'mock-admin-service',
        requiresAuth: true,
        allowedRoles: ['ADMIN'],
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

    const proxyRes = await fetch(`${gatewayUrl}/api/v1/auth/login?from=test`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-request-id': 'req-gw-123',
        // Attempted header spoofing on public route should be stripped before upstream sees it.
        'x-user-id': 'spoofed-id',
        'x-user-role': 'ADMIN',
      },
      body: JSON.stringify({ email: 'ada@example.com' }),
    });
    assert.equal(proxyRes.status, 200);
    assert.match(proxyRes.headers.get('set-cookie') ?? '', /access_token=abc/);
    const proxyBody = await proxyRes.json();
    assert.equal(proxyBody.ok, true);
    assert.equal(receivedRequest?.method, 'POST');
    assert.equal(receivedRequest?.url, '/api/v1/auth/login?from=test');
    assert.equal(receivedRequest?.requestId, 'req-gw-123');
    assert.equal(receivedRequest?.userId, undefined);
    assert.equal(receivedRequest?.userRole, undefined);
    assert.equal(receivedRequest?.body, JSON.stringify({ email: 'ada@example.com' }));

    const missingAuthRes = await fetch(`${gatewayUrl}/api/v1/users/profile`);
    assert.equal(missingAuthRes.status, 401);
    assert.equal((await missingAuthRes.json()).code, 'ACCESS_TOKEN_REQUIRED');

    const badAuthRes = await fetch(`${gatewayUrl}/api/v1/users/profile`, {
      headers: { cookie: 'access_token=invalid' },
    });
    assert.equal(badAuthRes.status, 401);
    assert.equal((await badAuthRes.json()).code, 'INVALID_ACCESS_TOKEN');

    const validToken = jwt.sign(
      { userId: 'user-42', role: 'USER', tokenType: 'access' },
      testSecret,
      { algorithm: 'HS256', subject: 'user-42', issuer: 'irctc-user-service', expiresIn: 60 },
    );
    const authedRes = await fetch(`${gatewayUrl}/api/v1/users/profile`, {
      headers: { authorization: `Bearer ${validToken}` },
    });
    assert.equal(authedRes.status, 200);
    assert.equal(receivedRequest?.userId, 'user-42');
    assert.equal(receivedRequest?.userRole, 'USER');

    // RBAC: USER accessing /admins -> 403 FORBIDDEN
    const forbiddenAdminRes = await fetch(`${gatewayUrl}/admins/stations/station`, {
      headers: { authorization: `Bearer ${validToken}` },
    });
    assert.equal(forbiddenAdminRes.status, 403);
    assert.equal((await forbiddenAdminRes.json()).code, 'FORBIDDEN');

    // RBAC: ADMIN accessing /admins -> 200 + x-user-role: ADMIN forwarded
    const adminToken = jwt.sign(
      { userId: 'admin-1', role: 'ADMIN', tokenType: 'access' },
      testSecret,
      { algorithm: 'HS256', subject: 'admin-1', issuer: 'irctc-user-service', expiresIn: 60 },
    );
    const allowedAdminRes = await fetch(`${gatewayUrl}/admins/stations/station`, {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(allowedAdminRes.status, 200);
    assert.equal(receivedRequest?.userId, 'admin-1');
    assert.equal(receivedRequest?.userRole, 'ADMIN');
  } finally {
    await Promise.all([closeServer(gateway), closeServer(upstream)]);
  }
});

test('proxy middleware trips circuit breaker on repeated 5xx errors and fast-fails with 503', async () => {
  let upstreamCalls = 0;
  let shouldFail = true;

  const upstream = http.createServer((_req, res) => {
    upstreamCalls += 1;
    if (shouldFail) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: 'Internal failure' }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  upstream.listen(0);
  const upstreamUrl = await listen(upstream);

  // Use a dedicated breaker registered for this test service with short cooldown.
  const breaker = getCircuitBreaker('breaker-integration-test');
  // Reset threshold/timeout via a custom CircuitBreaker attached by monkey-patching or configuring service:
  // Here createApp uses getCircuitBreaker('breaker-integration-test'); simulate 5 failures -> open.
  const app = createApp({
    rateLimiter: (_req, _res, next) => next(),
    routes: [
      {
        prefix: '/search',
        target: upstreamUrl,
        serviceName: 'breaker-integration-test',
        requiresAuth: false,
      },
    ],
  });

  const gateway = app.listen(0);
  const gatewayUrl = await listen(gateway);

  try {
    for (let i = 0; i < breaker.threshold; i += 1) {
      const res = await fetch(`${gatewayUrl}/search/trains`);
      assert.equal(res.status, 500);
    }

    assert.equal(breaker.state, 'open');
    const callsBeforeOpen = upstreamCalls;

    // Next request must fail fast with 503 without calling upstream.
    const openRes = await fetch(`${gatewayUrl}/search/trains`);
    assert.equal(openRes.status, 503);
    assert.equal((await openRes.json()).code, 'SERVICE_UNAVAILABLE');
    assert.equal(upstreamCalls, callsBeforeOpen);

    // Recover upstream and verify half_close -> close path.
    shouldFail = false;
    (breaker as unknown as { lastFailureTime: number }).lastFailureTime =
      Date.now() - breaker.timeout - 10;

    const recoveredRes = await fetch(`${gatewayUrl}/search/trains`);
    assert.equal(recoveredRes.status, 200);
    assert.equal(breaker.state, 'close');
    assert.equal(breaker.failureCount, 0);
  } finally {
    await Promise.all([closeServer(gateway), closeServer(upstream)]);
  }
});
