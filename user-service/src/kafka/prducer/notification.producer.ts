import {producer, connectProducer} from '../../config/kafka';
import logger from '../../config/logger';
import {KAFKA_TOPICS} from '../../../../shared/dist/constants/kafka-topics.js';
import {kafkaHeaders} from '../../../../shared/dist/utils/requestContext.js';


export class NotificationProducer {
    private isInitialized: boolean;
    private initPromise: Promise<void> | null;

    constructor(){
        this.isInitialized = false;
        this.initPromise = null;
    }

    async initialize(){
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


     // headers: correlation id. The outbox relay passes the stored ones; direct calls
     // pick up the current request's id.



     async sendMessage(topic:string, key:string, value:any, headers :Record<string, string | Buffer> = kafkaHeaders()){
          try{
               await this.initialize();
               const message = {
                    topic,
                    messages: [{
                         key: key || `${topic}-${Date.now()}`,
                         value: JSON.stringify(value),
                         headers,
                         timestamp: Date.now().toString()
                    }]
               }

               const result = await producer.send(message);
               logger.info(`Message sent to kafka topic: ${topic}`, {
                    key,
                    partition: result[0]?.partition,
                    offset: result[0]?.offset,
               });
               
               return result;
          }catch(error){
               const errorMessage = error instanceof Error ? error.message : String(error);
               const errorStack = error instanceof Error ? error.stack : undefined;
               logger.error(`Failed to send message to kafka topic: ${topic}`, {
                    error: errorMessage,
                    stack: errorStack,
                    key
               })
               throw error;
          }
     }
     async sendOtpEmail(email : string, otp: string, ttlMinutes = 5){
          return this.sendMessage(
               KAFKA_TOPICS.OTP_EMAIL,
               `otp-${email}`,
               {email, otp, ttlMinutes}
          )
     }


     async sendWelcomeEmail(email : string, firstName: string){
          return this.sendMessage(
               KAFKA_TOPICS.WELCOME_EMAIL,
               `welcome-${email}`,
               {email, firstName}
          )
     }



}

export const notificationProducer = new NotificationProducer();