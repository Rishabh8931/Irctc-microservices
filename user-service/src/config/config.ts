const port = Number(process.env.PORT ?? 4001);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

export const corsOrigins = (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const nodeEnv = process.env.NODE_ENV ?? 'development';
export const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
export const databaseUrl = process.env.DATABASE_URL;
export { port };
