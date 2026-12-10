import { createHash } from 'node:crypto';

export interface DeviceFingerprintRequest {
  ip: string | undefined;
  get(name: 'accept' | 'user-agent'): string | undefined;
}

export function generateDeviceId(req: DeviceFingerprintRequest): string {
  const fingerprint = JSON.stringify([
    req.ip ?? '',
    req.get('accept')?.trim() ?? '',
    req.get('user-agent')?.trim() ?? '',
  ]);

  return createHash('sha256').update(fingerprint).digest('hex');
}