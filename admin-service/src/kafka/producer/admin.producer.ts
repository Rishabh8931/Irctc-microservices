import { KAFKA_TOPICS } from '../../../../shared/dist/constants/kafka-topics.js';
import type {
  RouteEvent,
  ScheduleEvent,
  StationEvent,
  TrainEvent,
} from '../../../../shared/dist/events/admin.events.js';
import { kafkaHeaders } from '../../../../shared/dist/messaging/request-context.js';
import { connectProducer, producer, } from '../../config/kafka.ts';
import logger from '../../config/logger.ts';

// Shared Kafka producer wrapper for admin-service:
// ensures idempotent single initialization and automatically attaches x-request-id headers via kafkaHeaders().
export class AdminProducer {
  private isInitialized = false;
  private initPromise: Promise<void> | null = null;

  // Concurrent first calls ek hi connectProducer() promise ko await karte hain taaki duplicate connections na banein.
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    if (!this.initPromise) {
      this.initPromise = connectProducer()
        .then(() => {
          this.isInitialized = true;
        })
        .finally(() => {
          this.initPromise = null;
        });
    }

    await this.initPromise;
  }

  // Generic JSON publisher with request correlation headers and structured error logging.
  async sendMessage<T>(
    topic: string,
    key: string,
    value: T,
    headers: Record<string, string | Buffer> = kafkaHeaders(),
  ) {
    try {
      await this.initialize();
      const result = await producer.send({
        topic,
        messages: [
          {
            key: key || `${topic}-${Date.now()}`,
            value: JSON.stringify(value),
            headers,
            timestamp: Date.now().toString(),
          },
        ],
      });

      logger.info(`Message sent to kafka topic: ${topic}`, {
        key,
        partition: result[0]?.partition,
        offset: result[0]?.offset,
      });

      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error(`Failed to send message to kafka topic: ${topic}`, {
        error: errorMessage,
        stack: errorStack,
        key,
      });
      throw error;
    }
  }

  publishStationCreated(payload: StationEvent) {
    return this.sendMessage(KAFKA_TOPICS.STATION_CREATED, payload.id, payload);
  }

  publishStationUpdated(payload: StationEvent) {
    return this.sendMessage(KAFKA_TOPICS.STATION_UPDATED, payload.id, payload);
  }

  publishTrainCreated(payload: TrainEvent) {
    return this.sendMessage(KAFKA_TOPICS.TRAIN_CREATED, payload.id, payload);
  }

  publishTrainUpdated(payload: TrainEvent) {
    return this.sendMessage(KAFKA_TOPICS.TRAIN_UPDATED, payload.id, payload);
  }

  publishRouteCreated(payload: RouteEvent) {
    return this.sendMessage(KAFKA_TOPICS.ROUTE_CREATED, payload.trainId, payload);
  }

  publishRouteUpdated(payload: RouteEvent) {
    return this.sendMessage(KAFKA_TOPICS.ROUTE_UPDATED, payload.trainId, payload);
  }

  publishScheduleCreated(payload: ScheduleEvent) {
    return this.sendMessage(KAFKA_TOPICS.SCHEDULE_CREATED, payload.id, payload);
  }

  publishScheduleCancelled(payload: ScheduleEvent) {
    return this.sendMessage(KAFKA_TOPICS.SCHEDULE_CANCELLED, payload.id, payload);
  }
}

export const adminProducer = new AdminProducer();

