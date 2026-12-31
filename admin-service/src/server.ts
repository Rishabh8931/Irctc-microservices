import { registerProcessErrorLogging } from '../../shared/dist/logging/logger.js';
import app from './app.ts';
import { config } from './config/config.ts';
import { disconnectProducer } from './config/kafka.ts';
import logger from './config/logger.ts';
import { prismaService } from './config/prisma.ts';
import { redisService } from './config/redis.ts';

registerProcessErrorLogging(logger);

// Helper jo shutdown ya startup-crash hone par Redis, Prisma aur Kafka ko ek sath cleanly band karta hai
const closeResources = async (): Promise<void> => {
  await Promise.all([
    redisService.disconnect(),
    prismaService.disconnect(),
    disconnectProducer(),
  ]);
};

// Service entrypoint: pehle Redis aur Prisma singletons connect karta hai, phir HTTP server start karta hai
const startServer = async (): Promise<void> => {
  try {
    // Traffic aane se pehle Redis aur Postgres ready hona zaroori hai
    await Promise.all([redisService.connect(), prismaService.connect()]);

    const server = app.listen(config.app.port, () => {
      logger.info('Admin service listening', {
        port: config.app.port,
        env: config.app.nodeEnv,
      });
    });

    // Guard taaki agar SIGINT/SIGTERM ek se zyada baar aaye toh shutdown logic dubara na chale
    let isShuttingDown = false;
    const shutdown = (signal: NodeJS.Signals): void => {
      if (isShuttingDown) {
        return;
      }

      isShuttingDown = true;
      logger.info('Shutting down admin service', { signal });

      // Pehle nayi HTTP requests lena band karta hai, chal rahi requests complete hone ke baad DB/Redis/Kafka close karta hai
      server.close((error) => {
        if (error) {
          logger.error('HTTP server shutdown failed', {
            error: { message: error.message, stack: error.stack },
          });
          process.exitCode = 1;
        }

        void closeResources()
          .then(() => logger.info('Admin service connections closed'))
          .catch((disconnectError: unknown) => {
            logger.error('Resource shutdown failed', { error: disconnectError });
            process.exitCode = 1;
          });
      });
    };

    // Agar HTTP server bind karte waqt fatal error aaye (jaise port 4006 already in use), toh open resources close karke exit karo
    server.once('error', (error) => {
      logger.error('HTTP server error', {
        error: { message: error.message, stack: error.stack },
      });
      void closeResources()
        .catch((disconnectError: unknown) => {
          logger.error('Resource shutdown failed', { error: disconnectError });
        })
        .finally(() => {
          process.exitCode = 1;
        });
    });

    // Process termination signals par graceful shutdown register kar rahe hain
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    logger.error('Error starting admin service', { error });
    // Startup beech me fail ho (e.g. Redis connect hua par Prisma fail), toh jo connect ho chuka hai use clean close karo
    await closeResources().catch((disconnectError: unknown) => {
      logger.error('Resource shutdown after startup failure failed', {
        error: disconnectError,
      });
    });
    process.exitCode = 1;
  }
};

void startServer();
