import 'dotenv/config';
import app from './app.ts';
import { port } from './config/config.ts';
import logger from './config/logger.ts';
import { redisService } from './config/redis.ts';


const startServer = async (): Promise<void> => {
  try {
    await redisService.connect();

    const server = app.listen(port, () => {
      logger.info('User service listening', { port });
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

        void redisService
          .disconnect()
          .then(() => logger.info('Redis connection closed'))
          .catch((disconnectError: unknown) => {
            logger.error('Redis shutdown failed', { error: disconnectError });
            process.exitCode = 1;
          });
      });
    };

    server.once('error', (error) => {
      logger.error('HTTP server error', {
        error: { message: error.message, stack: error.stack },
      });
      void redisService
        .disconnect()
        .catch((disconnectError: unknown) => {
          logger.error('Redis shutdown failed', { error: disconnectError });
        })
        .finally(() => {
          process.exitCode = 1;
        });
    });

    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    logger.error('Error starting user service', { error });
    await redisService.disconnect().catch((disconnectError: unknown) => {
      logger.error('Redis shutdown after startup failure failed', { error: disconnectError });
    });
    process.exitCode = 1;
  }
};

void startServer();
