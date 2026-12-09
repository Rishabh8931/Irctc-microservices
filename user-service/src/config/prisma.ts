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
    this.client = globalForPrisma.prismaClient ?? new PrismaClient({ adapter });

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

  connect(): Promise<void> {
    return this.client.$connect();
  }

  async disconnect(): Promise<void> {
    await this.client.$disconnect();
    logger.info('Prisma disconnected');
  }
}

export const prismaService = PrismaService.getInstance();
export const prisma = prismaService.getClient();