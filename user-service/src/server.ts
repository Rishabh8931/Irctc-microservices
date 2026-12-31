import { registerProcessErrorLogging } from '../../shared/dist/logging/logger.js';
import app from './app.ts';
import { config } from './config/config.ts';
import logger from './config/logger.ts';
import { prismaService } from './config/prisma.ts';
import { redisService } from './config/redis.ts';

registerProcessErrorLogging(logger);


const startServer = async (): Promise<void> => {
  try {
    await Promise.all([redisService.connect(), prismaService.connect()]);

    const server = app.listen(config.app.port, () => {
      logger.info('User service listening', { port: config.app.port });
    });

    let isShuttingDown = false;
    const shutdown = (signal: NodeJS.Signals): void => {
      if (isShuttingDown) {
        return;
      }

      isShuttingDown = true;
      logger.info('Shutting down user service', { signal });
      server.close((error) => {
        if (error) {
          logger.error('HTTP server shutdown failed', {
            error: { message: error.message, stack: error.stack },
          });
          process.exitCode = 1;
        }

        void Promise.all([redisService.disconnect(), prismaService.disconnect()])
          .then(() => logger.info('Database connections closed'))
          .catch((disconnectError: unknown) => {
            logger.error('Database shutdown failed', { error: disconnectError });
            process.exitCode = 1;
          });
      });
    };

    server.once('error', (error) => {
      logger.error('HTTP server error', {
        error: { message: error.message, stack: error.stack },
      });
      void Promise.all([redisService.disconnect(), prismaService.disconnect()])
        .catch((disconnectError: unknown) => {
          logger.error('Database shutdown failed', { error: disconnectError });
        })
        .finally(() => {
          process.exitCode = 1;
        });
    });

    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    logger.error('Error starting user service', { error });
    await Promise.all([redisService.disconnect(), prismaService.disconnect()]).catch(
      (disconnectError: unknown) => {
        logger.error('Database shutdown after startup failure failed', { error: disconnectError });
      },
    );
    process.exitCode = 1;
  }
};

void startServer();
