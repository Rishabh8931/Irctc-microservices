import Kafka from 'kafkajs';
import { KAFKA_TOPICS } from '../../../shared/dist/constants/kafka-topics.js';
import { config } from './config.ts';
import logger from './logger.ts';

export const NOTIFICATION_TOPICS = [
  KAFKA_TOPICS.OTP_EMAIL,
  KAFKA_TOPICS.WELCOME_EMAIL,
  KAFKA_TOPICS.BOOKING_EMAIL,
  KAFKA_TOPICS.PAYMENT_EMAIL,
] as const;

export const kafka = new Kafka.Kafka({
  clientId: config.kafka.clientId,
  brokers: [...config.kafka.brokers],
  logLevel: Kafka.logLevel.INFO,
  retry: {
    initialRetryTime: 300,
    retries: 8,
    maxRetryTime: 30_000,
  },
});

export const consumer = kafka.consumer({
  groupId: config.kafka.groupId,
  allowAutoTopicCreation: true,
});

export const dlqProducer = kafka.producer({
  allowAutoTopicCreation: true,
});

export async function ensureNotificationTopics(): Promise<void> {
  const admin = kafka.admin();
  await admin.connect();

  try {
    const topicsToCreate = [...NOTIFICATION_TOPICS, KAFKA_TOPICS.DLQ_NOTIFICATION].map(
      (topic) => ({
        topic,
        numPartitions: 1,
        replicationFactor: 1,
      }),
    );

    await admin.createTopics({
      topics: topicsToCreate,
      waitForLeaders: true,
    });
  } catch (error) {
    logger.warn('Topic pre-creation check failed; relying on broker auto-creation', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    await admin.disconnect();
  }
}

