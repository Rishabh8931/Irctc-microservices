import { KAFKA_TOPICS } from '../../../../shared/dist/constants/kafka-topics.js';
import {
  kafkaHeaders,
  requestIdFromKafka,
  runWithRequestId,
} from '../../../../shared/dist/messaging/request-context.js';
import { config } from '../../config/config.ts';
import {
  consumer,
  dlqProducer,
  ensureNotificationTopics,
  NOTIFICATION_TOPICS,
} from '../../config/kafka.ts';
import logger from '../../config/logger.ts';
import { sendEmail } from '../../services/email.service.ts';
import {
  NotificationHandler,
  type DlqMessage,
} from '../../services/notification.handler.ts';

async function publishToDlq(dlqMessage: DlqMessage): Promise<void> {
  await dlqProducer.send({
    topic: KAFKA_TOPICS.DLQ_NOTIFICATION,
    messages: [
      {
        key: dlqMessage.key ?? `${dlqMessage.originalTopic}-${dlqMessage.offset}`,
        value: JSON.stringify(dlqMessage),
        headers: kafkaHeaders(),
        timestamp: Date.now().toString(),
      },
    ],
  });
}

export class NotificationConsumer {
  private readonly handler: NotificationHandler;
  private isRunning = false;

  constructor(handler?: NotificationHandler) {
    this.handler =
      handler ??
      new NotificationHandler({
        sendEmail,
        sendToDlq: publishToDlq,
        retryBackoffMs: config.kafka.retryBackoffMs,
      });
  }

  get running(): boolean {
    return this.isRunning;
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      return;
    }

    await ensureNotificationTopics();
    await Promise.all([consumer.connect(), dlqProducer.connect()]);

    await consumer.subscribe({
      topics: [...NOTIFICATION_TOPICS],
      fromBeginning: false,
    });

    await consumer.run({
      eachMessage: async ({ topic, partition, message, heartbeat }) => {
        const requestId = requestIdFromKafka(message);

        await runWithRequestId(requestId, () =>
          this.handler.handleMessage({
            topic,
            partition,
            offset: message.offset,
            key: message.key ? message.key.toString() : null,
            value: message.value ? message.value.toString('utf8') : null,
            heartbeat,
          }),
        );
      },
    });

    this.isRunning = true;
    logger.info('Notification Kafka consumer started', {
      groupId: config.kafka.groupId,
      topics: [...NOTIFICATION_TOPICS],
    });
  }

  async stop(): Promise<void> {
    await Promise.allSettled([consumer.disconnect(), dlqProducer.disconnect()]);
    this.isRunning = false;
    logger.info('Notification Kafka consumer stopped');
  }
}

export const notificationConsumer = new NotificationConsumer();

