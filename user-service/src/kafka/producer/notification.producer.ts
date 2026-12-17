import { KAFKA_TOPICS } from '../../../../shared/dist/constants/kafka-topics.js';
import type {
  OtpEmailEvent,
  WelcomeEmailEvent,
} from '../../../../shared/dist/events/notification.events.js';
import { kafkaHeaders } from '../../../../shared/dist/messaging/request-context.js';
import { connectProducer, producer } from '../../config/kafka.ts';
import logger from '../../config/logger.ts';

export class NotificationProducer {
  private isInitialized = false;
  private initPromise: Promise<void> | null = null;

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

  // headers: correlation id. The outbox relay passes stored headers; direct calls
  // pick up the current request's x-request-id from AsyncLocalStorage.
  async sendMessage<T>(
    topic: string,
    key: string,
    value: T,
    headers: Record<string, string | Buffer> = kafkaHeaders(),
  ) {
    try {
      await this.initialize();
      const message = {
        topic,
        messages: [
          {
            key: key || `${topic}-${Date.now()}`,
            value: JSON.stringify(value),
            headers,
            timestamp: Date.now().toString(),
          },
        ],
      };

      const result = await producer.send(message);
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

  async sendOtpEmail(email: string, otp: string, ttlMinutes = 5) {
    const payload: OtpEmailEvent = { email, otp, ttlMinutes };
    return this.sendMessage(KAFKA_TOPICS.OTP_EMAIL, `otp-${email}`, payload);
  }

  async sendWelcomeEmail(email: string, firstName: string) {
    const payload: WelcomeEmailEvent = { email, firstName };
    return this.sendMessage(KAFKA_TOPICS.WELCOME_EMAIL, `welcome-${email}`, payload);
  }
}

export const notificationProducer = new NotificationProducer();

