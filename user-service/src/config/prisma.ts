import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaClient } from '../generated/prisma/client.ts';
import { config } from './config.ts';
import logger from './logger.ts';

const globalForPrisma = globalThis as typeof globalThis & {
  prismaClient?: PrismaClient;
};

export class PrismaService {
  private static instance: PrismaService | undefined;
  private readonly client: PrismaClient;

  private constructor() {
    if (!config.database.url) {
      throw new Error('DATABASE_URL must be configured');
    }

    const adapter = new PrismaNeon({ connectionString: config.database.url });
    this.client =
      globalForPrisma.prismaClient ??
      new PrismaClient({
        adapter,
        // Neon serverless cold-starts can exceed Prisma's 2s default maxWait.
        transactionOptions: {
          maxWait: 10_000,
          timeout: 10_000,
        },
      });

    if (config.app.nodeEnv !== 'production') {
      globalForPrisma.prismaClient = this.client;
    }
  }

  static getInstance(): PrismaService {
    if (!PrismaService.instance) {
      PrismaService.instance = new PrismaService();
    }

    return PrismaService.instance;
  }

  getClient(): PrismaClient {
    return this.client;
  }

  async connect(): Promise<void> {
    await this.client.$connect();
    // Driver adapters initialize pools lazily; run a lightweight query so Neon wakes up on boot.
    await this.client.$queryRaw`SELECT 1`;
    logger.info('Prisma connected');
  }

  async disconnect(): Promise<void> {
    await this.client.$disconnect();
    logger.info('Prisma disconnected');
  }
}

export const prismaService = PrismaService.getInstance();
export const prisma = prismaService.getClient();