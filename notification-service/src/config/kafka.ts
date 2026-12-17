import { KAFKA_TOPICS } from '../../../shared/dist/constants/kafka-topics.js';
import { createKafkaClient } from '../../../shared/dist/messaging/kafka.js';
import { config } from './config.ts';
import logger from './logger.ts';

// All Kafka topics this consumer subscribes to for outbound email notifications.
export const NOTIFICATION_TOPICS = [
  KAFKA_TOPICS.OTP_EMAIL,
  KAFKA_TOPICS.WELCOME_EMAIL,
  KAFKA_TOPICS.BOOKING_EMAIL,
  KAFKA_TOPICS.PAYMENT_EMAIL,
] as const;

// Shared KafkaJS client configured with broker list and retry backoff.
export const kafka = createKafkaClient({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
});

// Consumer group instance that reads notification events from Kafka partitions.
export const consumer = kafka.consumer({
  groupId: config.kafka.groupId,
  allowAutoTopicCreation: true,
});

// Separate producer used only to forward failed/poison messages to the Dead-Letter Queue (DLQ).
export const dlqProducer = kafka.producer({
  allowAutoTopicCreation: true,
});

// Pre-create all notification topics + DLQ on startup so subscribing never fails on a fresh broker.
export async function ensureNotificationTopics(): Promise<void> {
  const admin = kafka.admin();
  await admin.connect();

  try {
    const existingTopics = new Set(await admin.listTopics());
    const topicsToCreate = [...NOTIFICATION_TOPICS, KAFKA_TOPICS.DLQ_NOTIFICATION]
      .filter((topic) => !existingTopics.has(topic))
      .map((topic) => ({
        topic,
        numPartitions: 1,
        replicationFactor: 1,
      }));

    if (topicsToCreate.length > 0) {
      await admin.createTopics({
        topics: topicsToCreate,
        waitForLeaders: true,
      });
    }
  } catch (error) {
    logger.warn('Topic pre-creation check failed; relying on broker auto-creation', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    await admin.disconnect();
  }
}

