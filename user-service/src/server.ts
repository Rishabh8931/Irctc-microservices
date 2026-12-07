import 'dotenv/config';
import app from './app.ts';
import { port } from './config/config.ts';
import logger from './config/logger.ts';


const startServer = async () => {
  try {
    app.listen(port, () => {
      logger.info(`Server is running on port ${port}`, { source: 'http' });
    });
  } catch (error) {
    logger.error('Error starting server', { source: 'http', error });
    process.exit(1);
  }
};

startServer(); 
