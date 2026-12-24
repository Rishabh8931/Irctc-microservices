import { createClient, type RedisClientOptions } from 'redis';

export type RedisClient = ReturnType<typeof createClient>;

export interface RedisLogger {
  info(message: string, meta?: Record<string, unknown>): unknown;
  warn(message: string, meta?: Record<string, unknown>): unknown;
  error(message: string, meta?: Record<string, unknown>): unknown;
}

export interface RedisConnectionConfig {
  url: string;
  reconnectBaseDelayMs: number;
  reconnectMaxDelayMs: number;
  reconnectJitterMs: number;
}

export function createRedisReconnectStrategy(
  redisConfig: Omit<RedisConnectionConfig, 'url'>,
  logger: RedisLogger,
) {
  return (retries: number, cause: Error): number => {
    const exponentialDelay = Math.min(
      redisConfig.reconnectBaseDelayMs * 2 ** retries,
      redisConfig.reconnectMaxDelayMs,
    );
    const jitter = Math.floor(Math.random() * redisConfig.reconnectJitterMs);
    const delay = Math.min(
      exponentialDelay + jitter,
      redisConfig.reconnectMaxDelayMs,
    );

    logger.warn('Redis reconnect scheduled', {
      attempt: retries + 1,
      delayMs: delay,
      reason: cause.message,
    });

    return delay;
  };
}

export class BaseRedisService {
  protected readonly client: RedisClient;
  private readonly logger: RedisLogger;
  private connectionPromise: Promise<RedisClient> | undefined;

  protected constructor(
    redisConfig: RedisConnectionConfig,
    logger: RedisLogger,
    options: RedisClientOptions = {},
  ) {
    this.logger = logger;
    const { socket: socketOptions, ...restOptions } = options;
    this.client = createClient({
      url: redisConfig.url,
      ...restOptions,
      socket: {
        reconnectStrategy: createRedisReconnectStrategy(redisConfig, logger),
        ...socketOptions,
      },
    });

    this.client.on('error', (error: unknown) => {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error('Redis client error', {
        error: { message: err.message, stack: err.stack },
      });
    });

    this.client.on('ready', () => {
      this.logger.info('Redis connection ready');
    });
  }

  getClient(): RedisClient {
    return this.client;
  }

  connect(): Promise<RedisClient> {
    if (this.client.isReady) {
      return Promise.resolve(this.client);
    }

    if (!this.connectionPromise) {
      this.connectionPromise = this.client.connect().catch((error: unknown) => {
        this.connectionPromise = undefined;
        throw error;
      });
    }

    return this.connectionPromise;
  }

  async disconnect(): Promise<void> {
    try {
      if (this.client.isOpen) {
        await this.client.close();
        this.logger.info('Disconnected from Redis');
      }
    } finally {
      this.connectionPromise = undefined;
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      await this.client.set(key, value, { EX: ttlSeconds });
    } else {
      await this.client.set(key, value);
    }
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async del(key: string): Promise<number> {
    return this.client.del(key);
  }

  sendCommand(args: string[]): Promise<unknown> {
    return this.client.sendCommand(args);
  }
}
