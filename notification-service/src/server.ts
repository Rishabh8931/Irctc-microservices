import http from 'node:http';
import { registerProcessErrorLogging } from '../../shared/dist/logging/logger.js';
import { config } from './config/config.ts';
import logger from './config/logger.ts';
import { notificationConsumer } from './kafka/consumer/notification.consumer.ts';

registerProcessErrorLogging(logger);

// Lightweight HTTP server exposing GET /health so Docker/orchestrators can probe consumer readiness.
function createHealthServer(): http.Server {
  return http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      const healthy = notificationConsumer.running;
      res.writeHead(healthy ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: healthy ? 'ok' : 'starting',
          kafkaConnected: healthy,
        }),
      );
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: 'Not found' }));
  });
}

// Boots the Kafka consumer, starts the /health HTTP endpoint, and wires SIGINT/SIGTERM graceful shutdown.
const startServer = async (): Promise<void> => {
  const server = createHealthServer();

  try {
    // Connect to Kafka and start consuming messages before accepting healthy probes.
    await notificationConsumer.start();

    server.listen(config.app.port, () => {
      logger.info('Notification service listening', { port: config.app.port });
    });

    // Guard against duplicate shutdown signals triggering stop() multiple times.
    let isShuttingDown = false;
    const shutdown = (signal: NodeJS.Signals): void => {
      if (isShuttingDown) {
        return;
      }

      isShuttingDown = true;
      logger.info('Shutting down notification service', { signal });

      server.close((error) => {
        if (error) {
          logger.error('HTTP health server shutdown failed', {
            error: { message: error.message, stack: error.stack },
          });
          process.exitCode = 1;
        }

        void notificationConsumer
          .stop()
          .catch((stopError: unknown) => {
            logger.error('Kafka consumer shutdown failed', { error: stopError });
            process.exitCode = 1;
          });
      });
    };

    server.once('error', (error) => {
      logger.error('HTTP health server error', {
        error: { message: error.message, stack: error.stack },
      });
      void notificationConsumer
        .stop()
        .catch((stopError: unknown) => {
          logger.error('Kafka consumer shutdown failed', { error: stopError });
        })
        .finally(() => {
          process.exitCode = 1;
        });
    });

    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    logger.error('Error starting notification service', { error });
    await notificationConsumer.stop().catch((stopError: unknown) => {
      logger.error('Kafka consumer shutdown after startup failure failed', {
        error: stopError,
      });
    });
    process.exitCode = 1;
  }
};

void startServer();

