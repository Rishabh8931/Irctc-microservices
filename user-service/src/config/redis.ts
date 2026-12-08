import { createClient } from 'redis';
import { redisUrl } from './config.ts';
import logger from './logger.ts';

type RedisClient = ReturnType<typeof createClient>;

export class RedisService {
  private static instance: RedisService | undefined;
  private readonly client: RedisClient;
  private connectionPromise: Promise<RedisClient> | undefined;

  private constructor() {
    this.client = createClient({ url: redisUrl });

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
      RedisService.instance = new RedisService();
    }

    return RedisService.instance;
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
        logger.info('Disconnected from Redis');
      }
    } finally {
      this.connectionPromise = undefined;
    }
  }
}

export const redisService = RedisService.getInstance();
