import type { RequestHandler } from 'express';

const notFound: RequestHandler = (req, _res, next) => {
  const error = new Error(`Route ${req.method} ${req.originalUrl} not found`);
  Object.assign(error, { statusCode: 404 });
  next(error);
};

export default notFound;
