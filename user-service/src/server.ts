import 'dotenv/config';
import app from './app.ts';
import { port } from './config/env.ts';
import logger from './config/logger.ts';

app.listen(port, () => {
  logger.info('User service listening', { port });
});
