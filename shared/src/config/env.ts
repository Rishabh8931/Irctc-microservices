const VALID_LOG_LEVELS = new Set([
  'error',
  'warn',
  'info',
  'http',
  'verbose',
  'debug',
  'silly',
]);

export function readOptionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}

export function readPositiveInteger(name: string, defaultValue: number): number {
  const rawValue = readOptionalEnv(name);
  if (rawValue === undefined) {
    return defaultValue;
  }

  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }

  return value;
}

export function readPort(name = 'PORT', defaultPort = 4000): number {
  const port = readPositiveInteger(name, defaultPort);
  if (port > 65_535) {
    throw new Error(`${name} must be between 1 and 65535`);
  }
  return port;
}

export function readBoolean(name: string, defaultValue: boolean): boolean {
  const rawValue = readOptionalEnv(name);
  if (rawValue === undefined) {
    return defaultValue;
  }

  if (rawValue === 'true') {
    return true;
  }
  if (rawValue === 'false') {
    return false;
  }

  throw new Error(`${name} must be "true" or "false"`);
}

export function readLogLevel(nodeEnv = readOptionalEnv('NODE_ENV') ?? 'development'): string {
  const configured = readOptionalEnv('LOG_LEVEL');
  if (configured && !VALID_LOG_LEVELS.has(configured)) {
    throw new Error(`LOG_LEVEL must be one of: ${[...VALID_LOG_LEVELS].join(', ')}`);
  }

  return configured ?? (nodeEnv === 'production' ? 'info' : 'debug');
}

export function readCsvEnv(name: string, fallback?: string): readonly string[] {
  const raw = readOptionalEnv(name) ?? fallback ?? '';
  return Object.freeze(
    raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

export function readUrl(name: string, defaultValue?: string): string {
  const raw = readOptionalEnv(name) ?? defaultValue;
  if (!raw) {
    throw new Error(`${name} must be configured`);
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${name} must use http or https protocol`);
  }

  return raw.replace(/\/+$/, '');
}

