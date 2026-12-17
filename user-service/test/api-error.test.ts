import assert from 'node:assert/strict';
import { test } from 'node:test';
import express, { type ErrorRequestHandler, type Express } from 'express';
import { z } from 'zod';
import { ApiResponse } from '../../shared/dist/http/api-response.js';
import { createErrorHandler } from '../../shared/dist/http/middleware.js';
import {
  AppError,
  ConflictError,
  InternalServerError,
} from '../../shared/dist/http/errors.js';

async function withServer<T>(
  app: Express,
  run: (baseUrl: string) => Promise<T>,
): Promise<T> {
  const server = app.listen(0);

  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Test server did not bind to a TCP address');
  }

  try {
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

function createTestApp(): Express {
  const app = express();
  app.use(express.json());

  app.get('/created', (_req, res) => {
    res.status(201).json(
      ApiResponse.created({ id: 'resource-1' }, { message: 'Created' }),
    );
  });
  app.get('/no-content', (_req, res) => {
    res.status(204).end();
  });
  app.get('/conflict', () => {
    throw new ConflictError('Email already exists', 'USER_ALREADY_EXISTS');
  });
  app.get('/unexpected', async () => {
    throw new Error('database password=hidden-secret');
  });
  app.get('/duplicate', () => {
    throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
  });
  app.post('/validation', (req, res) => {
    const schema = z.object({ email: z.email() });
    res.json(schema.parse(req.body));
  });
  app.get('/headers-sent', (_req, res, next) => {
    res.write('partial');
    next(new Error('failure after headers'));
  });
  app.use(createErrorHandler('production'));
  const finishSentResponse: ErrorRequestHandler = (_error, _req, res, _next) => {
    if (res.headersSent) {
      res.end();
      return;
    }

    res.status(500).end();
  };
  app.use(finishSentResponse);

  return app;
}

test('ApiResponse keeps HTTP status out of the JSON body and supports created/paginated data', () => {
  const created = ApiResponse.created({ id: 'resource-1' });
  assert.equal(created.success, true);
  assert.equal(created.message, 'Resource created successfully');
  assert.deepEqual(created.data, { id: 'resource-1' });
  assert.equal('statusCode' in created, false);
  assert.equal(Object.isFrozen(created), true);

  const paginated = ApiResponse.paginated(
    [{ id: 'resource-1' }],
    { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
  );
  assert.equal(paginated.data?.pagination.totalItems, 1);
  assert.equal(ApiResponse.ok(null).data, null);
  assert.equal(ApiResponse.accepted().success, true);
});

test('AppError preserves status, application code, cause, and prototype', () => {
  const cause = new Error('underlying failure');
  const error = new AppError('Request failed', 409, 'RESOURCE_CONFLICT', { cause });

  assert.ok(error instanceof Error);
  assert.ok(error instanceof AppError);
  assert.equal(error.name, 'AppError');
  assert.equal(error.statusCode, 409);
  assert.equal(error.code, 'RESOURCE_CONFLICT');
  assert.equal(error.cause, cause);
  assert.equal(new InternalServerError().isOperational, false);
});

test('error middleware standardizes errors and masks unexpected production details', async () => {
  await withServer(createTestApp(), async (baseUrl) => {
    const createdResponse = await fetch(`${baseUrl}/created`);
    assert.equal(createdResponse.status, 201);
    assert.deepEqual(await createdResponse.json(), {
      success: true,
      message: 'Created',
      data: { id: 'resource-1' },
      code: null,
    });

    const noContentResponse = await fetch(`${baseUrl}/no-content`);
    assert.equal(noContentResponse.status, 204);
    assert.equal(await noContentResponse.text(), '');

    const conflictResponse = await fetch(`${baseUrl}/conflict`);
    assert.equal(conflictResponse.status, 409);
    assert.deepEqual(await conflictResponse.json(), {
      success: false,
      message: 'Email already exists',
      data: null,
      code: 'USER_ALREADY_EXISTS',
    });

    const unexpectedResponse = await fetch(`${baseUrl}/unexpected`);
    assert.equal(unexpectedResponse.status, 500);
    const unexpectedBody = await unexpectedResponse.text();
    assert.equal(unexpectedBody.includes('database'), false);
    assert.equal(unexpectedBody.includes('hidden-secret'), false);
    assert.match(unexpectedBody, /Internal server error/);

    const duplicateResponse = await fetch(`${baseUrl}/duplicate`);
    assert.equal(duplicateResponse.status, 409);
    assert.deepEqual(await duplicateResponse.json(), {
      success: false,
      message: 'A record with the provided details already exists',
      data: null,
      code: 'CONFLICT',
    });
  });
});

test('error middleware handles malformed JSON, validation errors, and sent headers', async () => {
  await withServer(createTestApp(), async (baseUrl) => {
    const malformedResponse = await fetch(`${baseUrl}/validation`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"email":',
    });
    assert.equal(malformedResponse.status, 400);
    assert.deepEqual(await malformedResponse.json(), {
      success: false,
      message: 'Malformed JSON request',
      data: null,
      code: 'BAD_REQUEST',
    });

    const validationResponse = await fetch(`${baseUrl}/validation`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(validationResponse.status, 422);
    assert.deepEqual(await validationResponse.json(), {
      success: false,
      message: 'Request validation failed',
      data: null,
      code: 'VALIDATION_ERROR',
    });

    const sentHeadersResponse = await fetch(`${baseUrl}/headers-sent`);
    assert.equal(await sentHeadersResponse.text(), 'partial');
  });
});
