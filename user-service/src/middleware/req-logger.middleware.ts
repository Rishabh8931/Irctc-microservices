import type { RequestHandler } from 'express';
import logger from '../config/logger.ts';

const reqLogger: RequestHandler = (req, res, next) => {
  const start = Date.now();

  res.on('finish', () => {
    const routePath = req.route?.path;

    logger.info('Request completed', {
      method: req.method,
      path: typeof routePath === 'string' ? routePath : '/',
      statusCode: res.statusCode,
      durationMs: Date.now() - start,
    });
  });

  next();
};

export default reqLogger;
