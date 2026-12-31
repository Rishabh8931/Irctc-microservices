import { registerProcessErrorLogging } from '../../shared/dist/logging/logger.js';
import app from './app.ts';
import { config } from './config/config.ts';
import logger from './config/logger.ts';
import { redisService } from './config/redis.ts';
import { serviceRoutes } from './services/services.ts';

registerProcessErrorLogging(logger);

// Boots Redis, starts the HTTP gateway listener, and handles graceful SIGINT/SIGTERM shutdown.
const startServer = async (): Promise<void> => {
  try {
    // Connect Redis first so distributed rate-limiting is ready before traffic arrives.
    await redisService.connect();

    const server = app.listen(config.app.port, () => {
      logger.info('API gateway listening', {
        port: config.app.port,
        env: config.app.nodeEnv,
        corsOrigins: config.app.corsOrigins,
        routes: serviceRoutes.map((route) => ({
          prefix: route.prefix,
          serviceName: route.serviceName,
          target: route.target,
          requiresAuth: route.requiresAuth,
        })),
      });
    });

    // Guard against duplicate signals triggering shutdown multiple times.
    let isShuttingDown = false;
    const shutdown = (signal: NodeJS.Signals): void => {
      if (isShuttingDown) {
        return;
      }

      isShuttingDown = true;
      logger.info('Shutting down API gateway', { signal });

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

    // Cleanly close Redis if the HTTP server emits a fatal error (e.g., EADDRINUSE).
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
    logger.error('Error starting API gateway', { error });
    await redisService.disconnect().catch((disconnectError: unknown) => {
      logger.error('Redis shutdown after startup failure failed', {
        error: disconnectError,
      });
    });
    process.exitCode = 1;
  }
};

void startServer();

