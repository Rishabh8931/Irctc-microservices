import { createLogger, format, transports, type Logger, type transport } from 'winston';
import { getRequestId, getUserContext } from '../messaging/request-context.js';

export interface ServiceLoggerOptions {
  serviceName: string;
  level: string;
  environment?: string;
  pretty?: boolean;
  // Optional custom transports (useful in unit tests to capture formatted logs without patching stdout).
  transports?: transport[];
}

// Keys redacted automatically from any log metadata object (case-insensitive).
const SENSITIVE_KEY_PATTERN =
  /^(password|passphrase|otp|token|id_?token|access_?token|refresh_?token|hmac_?secret|secret|api_?key|x-api-key|client_?secret|authorization|cookie|set-cookie|smtp_?password|session_?id|otp_?session_?id|credential|private_?key|connection_?string|database_?url|direct_?url)$/i;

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
  'userId',
  'userRole',
  'stack',
  'splat',
]);

// Scrubs inline Bearer tokens and URL credentials (e.g. postgresql://user:pass@host) from arbitrary strings.
function redactStringSecrets(value: string): string {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/([a-z][a-z0-9+.-]*:\/\/[^:\s/]+:)([^@\s/]+)(@)/gi, '$1[REDACTED]$3');
}

// Recursively redact sensitive fields and inline secrets before serializing log metadata.
function redactValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') {
    return redactStringSecrets(value);
  }

  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactStringSecrets(value.message),
      stack: value.stack ? redactStringSecrets(value.stack) : undefined,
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

// Automatically attach active AsyncLocalStorage requestId and gateway user context (userId, userRole) to every log.
const attachRequestContext = format((info) => {
  const requestId = getRequestId();
  if (requestId && !info.requestId) {
    info.requestId = requestId;
  }

  const user = getUserContext();
  if (user?.userId && !info.userId) {
    info.userId = user.userId;
  }
  if (user?.role && !info.userRole) {
    info.userRole = user.role;
  }

  return info;
});

// Redact sensitive keys on top-level and nested metadata objects.
const redactMetadata = format((info) => {
  if (typeof info.message === 'string') {
    info.message = redactStringSecrets(info.message);
  }
  if (typeof info.stack === 'string') {
    info.stack = redactStringSecrets(info.stack);
  }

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
    const userBadge =
      typeof record.userId === 'string' && record.userId.length > 0
        ? ` ${ANSI_DIM}[user:${record.userId}${
            typeof record.userRole === 'string' && record.userRole.length > 0
              ? `:${record.userRole}`
              : ''
          }]${ANSI_RESET}`
        : '';
    const message = String(record.message ?? '');
    const metaString = formatMetaPairs(record);
    const metaSuffix = metaString ? `  ${ANSI_DIM}${metaString}${ANSI_RESET}` : '';
    const stack = extractStack(record);

    const header =
      `${ANSI_DIM}${timestamp}${ANSI_RESET} ` +
      `${levelColor}${levelLabel}${ANSI_RESET} ` +
      `${ANSI_CYAN}[${service}]${ANSI_RESET}${requestId}${userBadge} ` +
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
  transports: customTransports,
}: ServiceLoggerOptions): Logger {
  const usePretty = resolvePrettyMode(environment, pretty);

  return createLogger({
    level,
    defaultMeta: { service: serviceName },
    format: format.combine(
      attachRequestContext(),
      format.errors({ stack: true }),
      redactMetadata(),
      format.timestamp({
        format: usePretty ? 'YYYY-MM-DD HH:mm:ss.SSS' : undefined,
      }),
      usePretty ? createPrettyFormat() : format.json(),
    ),
    transports: customTransports ?? [new transports.Console()],
  });
}

const registeredLoggers = new WeakSet<Logger>();

// Logs process-wide unhandled rejections and uncaught exceptions before Node terminates or hides them.
export function registerProcessErrorLogging(logger: Logger): void {
  if (registeredLoggers.has(logger)) {
    return;
  }
  registeredLoggers.add(logger);

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Promise rejection', {
      error: reason instanceof Error ? reason : { message: String(reason) },
    });
  });

  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', { error });
    process.exitCode = 1;
  });
}
