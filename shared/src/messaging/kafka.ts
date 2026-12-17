import Kafka, { type Kafka as KafkaClient, type RetryOptions } from 'kafkajs';

export interface CreateKafkaClientOptions {
  clientId: string;
  brokers: readonly string[];
  logLevel?: number;
  retry?: RetryOptions;
}

export function createKafkaClient({
  clientId,
  brokers,
  logLevel = Kafka.logLevel.INFO,
  retry = {
    initialRetryTime: 300,
    retries: 8,
    maxRetryTime: 30_000,
  },
}: CreateKafkaClientOptions): KafkaClient {
  return new Kafka.Kafka({
    clientId,
    brokers: [...brokers],
    logLevel,
    retry,
  });
}

