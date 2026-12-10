import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  generateDeviceId,
  type DeviceFingerprintRequest,
} from '../src/utils/deviceFingerprint.ts';

function request(
  ip: string,
  accept: string,
  userAgent: string,
): DeviceFingerprintRequest {
  const headers: Record<string, string> = {
    accept,
    'user-agent': userAgent,
  };

  return {
    ip,
    get: (name) => headers[name.toLowerCase()],
  };
}

test('generates a deterministic SHA-256 device ID from request IP and headers', () => {
  const first = generateDeviceId(
    request('192.0.2.1', 'application/json', 'ExampleBrowser/1.0'),
  );
  const sameRequest = generateDeviceId(
    request('192.0.2.1', ' application/json ', ' ExampleBrowser/1.0 '),
  );

  assert.equal(first, sameRequest);
  assert.match(first, /^[\da-f]{64}$/);
});

test('changes the device ID when the IP, Accept, or User-Agent changes', () => {
  const baseId = generateDeviceId(
    request('192.0.2.1', 'application/json', 'ExampleBrowser/1.0'),
  );

  assert.notEqual(
    generateDeviceId(request('192.0.2.2', 'application/json', 'ExampleBrowser/1.0')),
    baseId,
  );
  assert.notEqual(
    generateDeviceId(request('192.0.2.1', 'text/html', 'ExampleBrowser/1.0')),
    baseId,
  );
  assert.notEqual(
    generateDeviceId(request('192.0.2.1', 'application/json', 'AnotherBrowser/1.0')),
    baseId,
  );
});
