import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DLQ_MAX_RETRIES,
  KAFKA_TOPICS,
} from '../../shared/dist/constants/kafka-topics.js';
import type { SendEmailOptions } from '../src/services/email.service.ts';
import {
  NotificationHandler,
  type DlqMessage,
} from '../src/services/notification.handler.ts';

test('processes OTP_EMAIL and delivers OTP verification email with ttlMinutes', async () => {
  const sentEmails: SendEmailOptions[] = [];
  const dlqMessages: DlqMessage[] = [];

  const handler = new NotificationHandler({
    sendEmail: async (options) => {
      sentEmails.push(options);
    },
    sendToDlq: async (msg) => {
      dlqMessages.push(msg);
    },
    retryBackoffMs: 0,
  });

  await handler.handleMessage({
    topic: KAFKA_TOPICS.OTP_EMAIL,
    partition: 0,
    offset: '10',
    key: 'otp-ada@example.com',
    value: JSON.stringify({
      email: 'ada@example.com',
      otp: '482910',
      ttlMinutes: 10,
    }),
  });

  assert.equal(dlqMessages.length, 0);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0]?.to, 'ada@example.com');
  assert.equal(sentEmails[0]?.subject, 'Verify your email address');
  assert.match(sentEmails[0]?.html ?? '', /482910/);
  assert.match(sentEmails[0]?.text ?? '', /10 minutes/);
});

test('processes WELCOME_EMAIL with escaped firstName', async () => {
  const sentEmails: SendEmailOptions[] = [];
  const handler = new NotificationHandler({
    sendEmail: async (options) => {
      sentEmails.push(options);
    },
    sendToDlq: async () => {},
    retryBackoffMs: 0,
  });

  await handler.handleMessage({
    topic: KAFKA_TOPICS.WELCOME_EMAIL,
    partition: 0,
    offset: '11',
    key: 'welcome-ada@example.com',
    value: JSON.stringify({
      email: 'ada@example.com',
      firstName: '<Ada>',
    }),
  });

  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0]?.subject, 'Welcome aboard!');
  assert.match(sentEmails[0]?.html ?? '', /Welcome, &lt;Ada&gt;!/);
});

test('processes BOOKING_EMAIL and PAYMENT_EMAIL payloads', async () => {
  const sentEmails: SendEmailOptions[] = [];
  const handler = new NotificationHandler({
    sendEmail: async (options) => {
      sentEmails.push(options);
    },
    sendToDlq: async () => {},
    retryBackoffMs: 0,
  });

  await handler.handleMessage({
    topic: KAFKA_TOPICS.BOOKING_EMAIL,
    partition: 0,
    offset: '12',
    key: 'booking-1',
    value: JSON.stringify({
      email: 'ada@example.com',
      pnr: '4512398760',
      status: 'CONFIRMED',
      trainNumber: '12951',
      trainName: 'Rajdhani Express',
    }),
  });

  await handler.handleMessage({
    topic: KAFKA_TOPICS.PAYMENT_EMAIL,
    partition: 0,
    offset: '13',
    key: 'pay-1',
    value: JSON.stringify({
      email: 'ada@example.com',
      paymentId: 'pay_123',
      amount: 1850,
      currency: 'INR',
      status: 'SUCCESS',
    }),
  });

  assert.equal(sentEmails.length, 2);
  assert.match(sentEmails[0]?.subject ?? '', /CONFIRMED.*4512398760/);
  assert.match(sentEmails[1]?.html ?? '', /INR 1850/);
});

test('retries transient email failures and succeeds within DLQ_MAX_RETRIES', async () => {
  let attempts = 0;
  let heartbeats = 0;
  const dlqMessages: DlqMessage[] = [];

  const handler = new NotificationHandler({
    sendEmail: async () => {
      attempts += 1;
      if (attempts < DLQ_MAX_RETRIES) {
        throw new Error('SMTP temporary timeout');
      }
    },
    sendToDlq: async (msg) => {
      dlqMessages.push(msg);
    },
    retryBackoffMs: 0,
    sleep: async () => {},
  });

  await handler.handleMessage({
    topic: KAFKA_TOPICS.OTP_EMAIL,
    partition: 0,
    offset: '14',
    key: 'otp-ada@example.com',
    value: JSON.stringify({ email: 'ada@example.com', otp: '111222' }),
    heartbeat: async () => {
      heartbeats += 1;
    },
  });

  assert.equal(attempts, DLQ_MAX_RETRIES);
  assert.equal(heartbeats, DLQ_MAX_RETRIES - 1);
  assert.equal(dlqMessages.length, 0);
});

test('routes message to DLQ after exhausting retries', async () => {
  let attempts = 0;
  const dlqMessages: DlqMessage[] = [];

  const handler = new NotificationHandler({
    sendEmail: async () => {
      attempts += 1;
      throw new Error('SMTP connection refused');
    },
    sendToDlq: async (msg) => {
      dlqMessages.push(msg);
    },
    retryBackoffMs: 0,
    sleep: async () => {},
  });

  await handler.handleMessage({
    topic: KAFKA_TOPICS.OTP_EMAIL,
    partition: 1,
    offset: '99',
    key: 'otp-ada@example.com',
    value: JSON.stringify({ email: 'ada@example.com', otp: '111222' }),
  });

  assert.equal(attempts, DLQ_MAX_RETRIES);
  assert.equal(dlqMessages.length, 1);
  assert.equal(dlqMessages[0]?.originalTopic, KAFKA_TOPICS.OTP_EMAIL);
  assert.equal(dlqMessages[0]?.partition, 1);
  assert.equal(dlqMessages[0]?.offset, '99');
  assert.equal(dlqMessages[0]?.attempts, DLQ_MAX_RETRIES);
  assert.equal(dlqMessages[0]?.error, 'SMTP connection refused');
});

test('routes invalid JSON or schema payload directly to DLQ without retrying', async () => {
  let sendCalls = 0;
  const dlqMessages: DlqMessage[] = [];

  const handler = new NotificationHandler({
    sendEmail: async () => {
      sendCalls += 1;
    },
    sendToDlq: async (msg) => {
      dlqMessages.push(msg);
    },
    retryBackoffMs: 0,
  });

  await handler.handleMessage({
    topic: KAFKA_TOPICS.OTP_EMAIL,
    partition: 0,
    offset: '100',
    key: null,
    value: '{not-valid-json',
  });

  await handler.handleMessage({
    topic: KAFKA_TOPICS.OTP_EMAIL,
    partition: 0,
    offset: '101',
    key: null,
    value: JSON.stringify({ email: 'not-an-email' }),
  });

  assert.equal(sendCalls, 0);
  assert.equal(dlqMessages.length, 2);
  assert.equal(dlqMessages[0]?.attempts, 1);
  assert.equal(dlqMessages[1]?.attempts, 1);
});

