import { createKafkaClient } from '../../../shared/dist/messaging/kafka.js';
import { config } from './config.ts';
import logger from './logger.ts';

// Shared createKafkaClient use karke Kafka client initialize kar rahe hain (admin events jaise train/station/schedule publish karne ke liye)
export const kafka = createKafkaClient({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
});

// Idempotent producer: duplicate messages bhejne se rokta hai aur topic missing hone par auto-create allow karta hai
export const producer = kafka.producer({
  allowAutoTopicCreation: true,
  idempotent: true,
  maxInFlightRequests: 1,
  transactionTimeout: 30_000,
});

// Flag taaki connectProducer / disconnectProducer baar-baar call hone par redundant operations na karein
let isConnected = false;

// Jab service ko event publish karna ho tab producer connect karta hai
export const connectProducer = async (): Promise<void> => {
  if (!isConnected) {
    await producer.connect();
    isConnected = true;
    logger.info('Kafka producer connected');
  }
};

// Shutdown ke waqt cleanly Kafka connection close karta hai
export const disconnectProducer = async (): Promise<void> => {
  if (isConnected) {
    await producer.disconnect();
    isConnected = false;
    logger.info('Kafka producer disconnected');
  }
};
