import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaClient } from '../generated/prisma/client.ts';
import { config } from './config.ts';
import logger from './logger.ts';

// Development mode me `tsx watch` file change hone par modules dubara load karta hai.
// globalThis par client store karne se hot-reload ke baad naya DB connection pool nahi banta, purana hi reuse hota hai.
const globalForPrisma = globalThis as typeof globalThis & {
  prismaClient?: PrismaClient;
};

// Singleton Pattern: poori admin-service me sirf ek hi PrismaService aur ek hi PrismaClient instance rahega
// taaki multiple DB connection objects khulkar connection limit exhaust na ho.
export class PrismaService {
  private static instance: PrismaService | undefined;
  private readonly client: PrismaClient;

  // Private constructor isliye rakha hai taaki bahar se koi `new PrismaService()` na kar sake
  private constructor() {
    if (!config.database.url) {
      throw new Error('DATABASE_URL must be configured');
    }

    // Neon serverless Postgres ke liye adapter configure kar rahe hain.
    // Agar DATABASE_URL me ?schema=admin diya ho toh adapter ko bhi wahi schema pass karte hain taaki dusri services ke tables se conflict na ho.
    const schema = new URL(config.database.url).searchParams.get('schema') ?? undefined;
    const adapter = new PrismaNeon(
      { connectionString: config.database.url },
      schema ? { schema } : undefined,
    );

    // Agar globalThis pe pehle se client bana hai (dev reload me) toh wahi reuse karo, warna naya banao
    this.client =
      globalForPrisma.prismaClient ??
      new PrismaClient({
        adapter,
        // Neon cold-start hone par 2s default timeout kam pad sakta hai, isliye 10s rakha hai
        transactionOptions: {
          maxWait: 10_000,
          timeout: 10_000,
        },
      });

    if (config.app.nodeEnv !== 'production') {
      globalForPrisma.prismaClient = this.client;
    }
  }

  // Yehi single entry point hai jo hamesha ek hi PrismaService object return karta hai
  static getInstance(): PrismaService {
    if (!PrismaService.instance) {
      PrismaService.instance = new PrismaService();
    }

    return PrismaService.instance;
  }

  // Repositories ko actual PrismaClient dene ke liye getter
  getClient(): PrismaClient {
    return this.client;
  }

  // Startup par DB connect aur warm-up karta hai; SELECT 1 isliye chalate hain kyunki driver adapter pool lazily kholta hai
  async connect(): Promise<void> {
    await this.client.$connect();
    await this.client.$queryRaw`SELECT 1`;
    logger.info('Prisma connected');
  }

  // Graceful shutdown ke time cleanly DB connections band karne ke liye
  async disconnect(): Promise<void> {
    await this.client.$disconnect();
    logger.info('Prisma disconnected');
  }
}

// Poore app me import karne ke liye pre-created singleton instances export kiye gaye hain
export const prismaService = PrismaService.getInstance();
export const prisma = prismaService.getClient();
