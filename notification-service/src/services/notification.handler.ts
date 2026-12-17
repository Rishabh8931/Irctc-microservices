import { z } from 'zod';
import {
  DLQ_MAX_RETRIES,
  KAFKA_TOPICS,
} from '../../../shared/dist/constants/kafka-topics.js';
import type { DlqEnvelope } from '../../../shared/dist/events/notification.events.js';
import logger from '../config/logger.ts';
import {
  createBookingEmail,
  createOtpVerificationEmail,
  createPaymentEmail,
  createWelcomeEmail,
} from '../templates/email.templates.ts';
import type { SendEmailOptions } from './email.service.ts';

export type DlqMessage = DlqEnvelope;

// Runtime Zod schemas validating incoming Kafka JSON payloads for each notification topic.
const otpEmailSchema = z.object({
  email: z.string().email(),
  otp: z.string().min(1),
  ttlMinutes: z.number().int().positive().optional(),
});

const welcomeEmailSchema = z
  .object({
    email: z.string().email(),
    firstName: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
  })
  .refine((data) => Boolean(data.firstName?.trim() || data.name?.trim()), {
    message: 'Either firstName or name is required',
  });

const bookingEmailSchema = z.object({
  email: z.string().email(),
  bookingId: z.string().min(1).optional(),
  pnr: z.string().min(1).optional(),
  status: z.string().min(1).optional(),
  trainName: z.string().optional(),
  trainNumber: z.string().optional(),
  travelDate: z.string().optional(),
  totalAmount: z.union([z.number(), z.string()]).optional(),
  subject: z.string().optional(),
  html: z.string().optional(),
  text: z.string().optional(),
});

const paymentEmailSchema = z.object({
  email: z.string().email(),
  paymentId: z.string().min(1).optional(),
  bookingId: z.string().min(1).optional(),
  amount: z.union([z.number(), z.string()]).optional(),
  currency: z.string().optional(),
  status: z.string().min(1).optional(),
  subject: z.string().optional(),
  html: z.string().optional(),
  text: z.string().optional(),
});

export interface IncomingKafkaMessage {
  topic: string;
  partition: number;
  offset: string;
  key: string | null;
  value: string | null;
  heartbeat?: () => Promise<void>;
}

export interface NotificationHandlerDependencies {
  sendEmail: (options: SendEmailOptions) => Promise<unknown>;
  sendToDlq: (dlqMessage: DlqMessage) => Promise<unknown>;
  maxRetries?: number;
  retryBackoffMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

// Marks malformed/invalid payloads so handleMessage skips retries and routes straight to the DLQ.
class NonRetryableMessageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NonRetryableMessageError';
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Validates a parsed Kafka payload against its topic schema and renders the matching email template.
function buildEmailFromTopic(topic: string, parsedPayload: unknown): SendEmailOptions {
  switch (topic) {
    case KAFKA_TOPICS.OTP_EMAIL: {
      const result = otpEmailSchema.safeParse(parsedPayload);
      if (!result.success) {
        throw new NonRetryableMessageError(
          `Invalid OTP email payload: ${result.error.issues[0]?.message ?? 'validation failed'}`,
        );
      }

      return {
        to: result.data.email,
        ...createOtpVerificationEmail(result.data.otp, result.data.ttlMinutes ?? 5),
      };
    }

    case KAFKA_TOPICS.WELCOME_EMAIL: {
      const result = welcomeEmailSchema.safeParse(parsedPayload);
      if (!result.success) {
        throw new NonRetryableMessageError(
          `Invalid welcome email payload: ${result.error.issues[0]?.message ?? 'validation failed'}`,
        );
      }

      return {
        to: result.data.email,
        ...createWelcomeEmail(result.data.firstName ?? result.data.name),
      };
    }

    case KAFKA_TOPICS.BOOKING_EMAIL: {
      const result = bookingEmailSchema.safeParse(parsedPayload);
      if (!result.success) {
        throw new NonRetryableMessageError(
          `Invalid booking email payload: ${result.error.issues[0]?.message ?? 'validation failed'}`,
        );
      }

      return {
        to: result.data.email,
        ...createBookingEmail(result.data),
      };
    }

    case KAFKA_TOPICS.PAYMENT_EMAIL: {
      const result = paymentEmailSchema.safeParse(parsedPayload);
      if (!result.success) {
        throw new NonRetryableMessageError(
          `Invalid payment email payload: ${result.error.issues[0]?.message ?? 'validation failed'}`,
        );
      }

      return {
        to: result.data.email,
        ...createPaymentEmail(result.data),
      };
    }

    default:
      throw new NonRetryableMessageError(`Unsupported notification topic: ${topic}`);
  }
}

// Processes individual Kafka messages: validates payload, retries transient email failures, and routes failed messages to DLQ.
export class NotificationHandler {
  private readonly sendEmail: NotificationHandlerDependencies['sendEmail'];
  private readonly sendToDlq: NotificationHandlerDependencies['sendToDlq'];
  private readonly maxRetries: number;
  private readonly retryBackoffMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(dependencies: NotificationHandlerDependencies) {
    this.sendEmail = dependencies.sendEmail;
    this.sendToDlq = dependencies.sendToDlq;
    this.maxRetries = dependencies.maxRetries ?? DLQ_MAX_RETRIES;
    this.retryBackoffMs = dependencies.retryBackoffMs ?? 1_000;
    this.sleep = dependencies.sleep ?? defaultSleep;
  }

  async handleMessage(input: IncomingKafkaMessage): Promise<void> {
    let emailOptions: SendEmailOptions;

    // Step 1: Parse JSON and validate against the topic schema; invalid/poison messages go straight to DLQ.
    try {
      if (!input.value) {
        throw new NonRetryableMessageError('Kafka message value is empty');
      }

      let parsed: unknown;
      // Step 1: Parse JSON and validate against the topic schema; invalid/poison messages go straight to DLQ.
    try {
        parsed = JSON.parse(input.value);
      } catch (error) {
        throw new NonRetryableMessageError(
          `Invalid JSON payload: ${error instanceof Error ? error.message : String(error)}`,
        );
      }

      emailOptions = buildEmailFromTopic(input.topic, parsed);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.error('Non-retryable Kafka message routed to DLQ', {
        topic: input.topic,
        partition: input.partition,
        offset: input.offset,
        key: input.key,
        error: reason,
      });

      await this.sendToDlq({
        originalTopic: input.topic,
        partition: input.partition,
        offset: input.offset,
        key: input.key,
        attempts: 1,
        error: reason,
        failedAt: new Date().toISOString(),
        payload: input.value,
      });
      return;
    }

    // Step 2: Attempt email delivery with linear backoff retries (up to maxRetries) for transient provider errors.
    let lastError: unknown;
    for (let attempt = 1; attempt <= this.maxRetries; attempt += 1) {
      // Step 1: Parse JSON and validate against the topic schema; invalid/poison messages go straight to DLQ.
    try {
        await this.sendEmail(emailOptions);
        logger.info('Processed notification message', {
          topic: input.topic,
          partition: input.partition,
          offset: input.offset,
          key: input.key,
          attempt,
        });
        return;
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        logger.warn('Failed to deliver notification email', {
          topic: input.topic,
          partition: input.partition,
          offset: input.offset,
          key: input.key,
          attempt,
          maxRetries: this.maxRetries,
          error: message,
        });

        if (attempt < this.maxRetries) {
          if (input.heartbeat) {
            await input.heartbeat();
          }
          if (this.retryBackoffMs > 0) {
            await this.sleep(this.retryBackoffMs * attempt);
          }
        }
      }
    }

    // Step 3: All retries exhausted — publish failure details and original payload to the DLQ.
    const errorMessage =
      lastError instanceof Error ? lastError.message : String(lastError);

    logger.error('Exhausted retries; routing notification message to DLQ', {
      topic: input.topic,
      partition: input.partition,
      offset: input.offset,
      key: input.key,
      attempts: this.maxRetries,
      error: errorMessage,
    });

    await this.sendToDlq({
      originalTopic: input.topic,
      partition: input.partition,
      offset: input.offset,
      key: input.key,
      attempts: this.maxRetries,
      error: errorMessage,
      failedAt: new Date().toISOString(),
      payload: input.value,
    });
  }
}

