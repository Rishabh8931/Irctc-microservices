import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { test } from 'node:test';
import express from 'express';
import { transports } from 'winston';
import { createRequestLogger } from '../../shared/dist/http/middleware.js';
import { createServiceLogger } from '../../shared/dist/logging/logger.js';
import { requestContextMiddleware } from '../../shared/dist/messaging/request-context.js';

function createBufferedJsonLogger() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(chunk.toString('utf8'));
      callback();
    },
  });

  const logger = createServiceLogger({
    serviceName: 'test-service',
    level: 'debug',
    environment: 'production',
    pretty: false,
    transports: [new transports.Stream({ stream })],
  });

  return {
    logger,
    readEntries: () =>
      lines
        .join('')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

test('createServiceLogger attaches requestId, userId, userRole and redacts secrets & DB URLs', async () => {
  const { logger, readEntries } = createBufferedJsonLogger();
  const app = express();

  app.use(requestContextMiddleware);
  app.use(createRequestLogger(logger));
  app.get('/audit', (_req, res) => {
    logger.info('Audit event Bearer my-secret-jwt', {
      password: 'plain-password',
      dbUrl: 'postgresql://neondb_owner:supersecret@ep-host.neon.tech/neondb',
    });
    res.status(200).json({ ok: true });
  });
  app.get('/warn-route', (_req, res) => {
    res.status(403).json({ ok: false });
  });

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Expected TCP address');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const res = await fetch(`${baseUrl}/audit`, {
      headers: {
        'x-request-id': 'req-trace-999',
        'x-user-id': 'admin-42',
        'x-user-role': 'ADMIN',
      },
    });
    assert.equal(res.status, 200);

    const warnRes = await fetch(`${baseUrl}/warn-route`, {
      headers: { 'x-request-id': 'req-warn-1' },
    });
    assert.equal(warnRes.status, 403);

    const entries = readEntries();
    const auditEntry = entries.find((e) => String(e.message).startsWith('Audit event'));
    assert.ok(auditEntry);
    assert.equal(auditEntry.requestId, 'req-trace-999');
    assert.equal(auditEntry.userId, 'admin-42');
    assert.equal(auditEntry.userRole, 'ADMIN');
    assert.equal(auditEntry.password, '[REDACTED]');
    assert.equal(
      auditEntry.dbUrl,
      'postgresql://neondb_owner:[REDACTED]@ep-host.neon.tech/neondb',
    );
    assert.equal(auditEntry.message, 'Audit event Bearer [REDACTED]');

    const completedWarn = entries.find(
      (e) => e.message === 'Request completed' && e.statusCode === 403,
    );
    assert.ok(completedWarn);
    assert.equal(completedWarn.level, 'warn');
    assert.equal(typeof completedWarn.durationMs, 'number');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

