import { createClient, type RedisClientOptions } from 'redis';
import { config } from './config.ts';
import logger from './logger.ts';

type RedisClient = ReturnType<typeof createClient>;

const ROTATE_TOKEN_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  return 1
end
return 0
`;

export class RedisService {
  private static instance: RedisService | undefined;
  private readonly client: RedisClient;
  private connectionPromise: Promise<RedisClient> | undefined;

  private constructor(url: string, options: RedisClientOptions = {}) {
    this.client = createClient({ url, ...options });

    this.client.on('error', (error) => {
      logger.error('Redis client error', {
        error: { message: error.message, stack: error.stack },
      });
    });

    this.client.on('ready', () => {
      logger.info('Redis connection ready');
    });
  }

  static getInstance(): RedisService {
    if (!RedisService.instance) {
      RedisService.instance = new RedisService(config.redis.url, {
        socket: {
          reconnectStrategy: (retries, cause) => {
            const exponentialDelay = Math.min(
              config.redis.reconnectBaseDelayMs * 2 ** retries,
              config.redis.reconnectMaxDelayMs,
            );
            const jitter = Math.floor(
              Math.random() * config.redis.reconnectJitterMs,
            );
            const delay = Math.min(
              exponentialDelay + jitter,
              config.redis.reconnectMaxDelayMs,
            );

            logger.warn('Redis reconnect scheduled', {
              attempt: retries + 1,
              delayMs: delay,
              reason: cause.message,
            });

            return delay;
          },
        },
      });
    }

    return RedisService.instance;
  }

  getClient(): RedisClient {
    return this.client;
  }

  async storeTokens(
    key:string,
    value:string,
    ttlSeconds:number
  ): Promise<void> {
    if (!key || !value || !ttlSeconds) {
      throw new TypeError('key, value, and ttlSeconds are required');
    }

    await this.client.set(
     key,
     value,
    { EX: ttlSeconds }
    );
  }

  async rotateStoredToken(
    key: string,
    currentTokenId: string,
    nextTokenId: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    if (!key || !currentTokenId || !nextTokenId || ttlSeconds <= 0) {
      throw new TypeError('Token key, IDs, and a positive TTL are required');
    }

    const result = await this.client.eval(ROTATE_TOKEN_SCRIPT, {
      keys: [key],
      arguments: [currentTokenId, nextTokenId, String(ttlSeconds)],
    });

    return result === 1;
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
        logger.info('Disconnected from Redis');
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
}

export const redisService = RedisService.getInstance();
