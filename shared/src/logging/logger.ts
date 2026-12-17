import { createLogger, format, transports, type Logger } from 'winston';
import { getRequestId } from '../messaging/request-context.js';

export interface ServiceLoggerOptions {
  serviceName: string;
  level: string;
  environment?: string;
  pretty?: boolean;
}

const SENSITIVE_KEY_PATTERN =
  /^(password|passphrase|otp|token|access_?token|refresh_?token|hmac_?secret|secret|api_?key|client_?secret|authorization|cookie|smtp_?password)$/i;

const LEVEL_COLORS: Readonly<Record<string, string>> = {
  error: '\x1b[31m', // red
  warn: '\x1b[33m',  // yellow
  info: '\x1b[32m',  // green
  http: '\x1b[36m',  // cyan
  verbose: '\x1b[34m',
  debug: '\x1b[35m', // magenta
  silly: '\x1b[90m', // gray
};

const ANSI_RESET = '\x1b[0m';
const ANSI_DIM = '\x1b[2m';
const ANSI_CYAN = '\x1b[36m';

const RESERVED_LOG_KEYS = new Set([
  'timestamp',
  'level',
  'message',
  'service',
  'requestId',
  'stack',
  'splat',
]);

// Recursively redact sensitive fields before serializing log metadata.
function redactValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    };
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    output[key] = SENSITIVE_KEY_PATTERN.test(key)
      ? '[REDACTED]'
      : redactValue(entry, seen);
  }
  return output;
}

// Attach active AsyncLocalStorage correlation ID to every log record.
const attachRequestId = format((info) => {
  const requestId = getRequestId();
  if (requestId) {
    info.requestId = requestId;
  }
  return info;
});

// Redact sensitive keys on top-level and nested metadata objects.
const redactMetadata = format((info) => {
  for (const key of Object.keys(info)) {
    if (RESERVED_LOG_KEYS.has(key)) {
      continue;
    }

    info[key] = SENSITIVE_KEY_PATTERN.test(key)
      ? '[REDACTED]'
      : redactValue(info[key]);
  }
  return info;
});

function formatScalar(value: unknown): string {
  if (typeof value === 'string') {
    return value.length === 0 || /[\s="]/.test(value)
      ? JSON.stringify(value)
      : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return String(value);
  }
  return JSON.stringify(value);
}

function extractStack(info: Record<string, unknown>): string | undefined {
  if (typeof info.stack === 'string' && info.stack.length > 0) {
    return info.stack;
  }

  const error = info.error;
  if (
    error !== null &&
    typeof error === 'object' &&
    'stack' in error &&
    typeof error.stack === 'string' &&
    error.stack.length > 0
  ) {
    return error.stack;
  }

  return undefined;
}

function formatMetaPairs(info: Record<string, unknown>): string {
  const pairs: string[] = [];

  for (const [key, rawValue] of Object.entries(info)) {
    if (RESERVED_LOG_KEYS.has(key) || rawValue === undefined) {
      continue;
    }

    if (
      key === 'error' &&
      rawValue !== null &&
      typeof rawValue === 'object' &&
      'message' in rawValue
    ) {
      const errorObj = { ...(rawValue as Record<string, unknown>) };
      delete errorObj.stack;
      const msg = errorObj.message;
      pairs.push(`error=${formatScalar(msg ?? errorObj)}`);
      continue;
    }

    pairs.push(`${key}=${formatScalar(rawValue)}`);
  }

  return pairs.join(' ');
}

function createPrettyFormat() {
  return format.printf((info) => {
    const record = info as Record<string, unknown>;
    const rawLevel = String(record.level ?? 'info').toLowerCase();
    const levelLabel = rawLevel.toUpperCase().padEnd(5, ' ');
    const levelColor = LEVEL_COLORS[rawLevel] ?? '';
    const timestamp = String(record.timestamp ?? new Date().toISOString());
    const service = String(record.service ?? 'app');
    const requestId =
      typeof record.requestId === 'string' && record.requestId.length > 0
        ? ` ${ANSI_DIM}[req:${record.requestId}]${ANSI_RESET}`
        : '';
    const message = String(record.message ?? '');
    const metaString = formatMetaPairs(record);
    const metaSuffix = metaString ? `  ${ANSI_DIM}${metaString}${ANSI_RESET}` : '';
    const stack = extractStack(record);

    const header =
      `${ANSI_DIM}${timestamp}${ANSI_RESET} ` +
      `${levelColor}${levelLabel}${ANSI_RESET} ` +
      `${ANSI_CYAN}[${service}]${ANSI_RESET}${requestId} ` +
      `${message}${metaSuffix}`;

    return stack ? `${header}\n${ANSI_DIM}${stack}${ANSI_RESET}` : header;
  });
}

function resolvePrettyMode(environment: string, prettyOverride?: boolean): boolean {
  if (prettyOverride !== undefined) {
    return prettyOverride;
  }

  const configuredFormat = process.env.LOG_FORMAT?.trim().toLowerCase();
  if (configuredFormat === 'json') {
    return false;
  }
  if (configuredFormat === 'pretty') {
    return true;
  }

  return environment !== 'production';
}

export function createServiceLogger({
  serviceName,
  level,
  environment = process.env.NODE_ENV?.trim() || 'development',
  pretty,
}: ServiceLoggerOptions): Logger {
  const usePretty = resolvePrettyMode(environment, pretty);

  return createLogger({
    level,
    defaultMeta: { service: serviceName },
    format: format.combine(
      attachRequestId(),
      format.errors({ stack: true }),
      redactMetadata(),
      format.timestamp({
        format: usePretty ? 'YYYY-MM-DD HH:mm:ss.SSS' : undefined,
      }),
      usePretty ? createPrettyFormat() : format.json(),
    ),
    transports: [new transports.Console()],
  });
}
