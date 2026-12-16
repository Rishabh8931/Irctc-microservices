import Kafka from 'kafkajs';
import {config} from './config';
import logger from './logger';

 export const kafka = new Kafka.Kafka({
    clientId: config.kafka.clientId,
    brokers: [...config.kafka.brokers], 
    logLevel: Kafka.logLevel.INFO,
    retry :  {
        initialRetryTime: 300,
        retries: 8,
        maxRetryTime: 30000,
    }
})



export const producer = kafka.producer({
    allowAutoTopicCreation: true,
    idempotent: true,
    maxInFlightRequests: 1,
    transactionTimeout: 30000,
})


let isConnected = false;

export const connectProducer = async () => {
    if (!isConnected) {
        await producer.connect();
        isConnected = true;
        logger.info('Kafka producer connected');
    }
}

export const disconnectProducer = async () => {
    if (isConnected) {
        await producer.disconnect();
        isConnected = false;
        logger.info('Kafka producer disconnected');
    }
}
 

//Gracefull shutdown
process.on('SIGINT', async () => {
    logger.info('SIGINT received. Disconnecting Kafka producer...');
    await disconnectProducer();
    process.exit(0);
});

process.on('SIGTERM', async () => {
    logger.info('SIGTERM received. Disconnecting Kafka producer...');
    await disconnectProducer();
    process.exit(0);
});