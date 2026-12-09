import type { RequestHandler } from 'express';
import { NotFoundError } from '../utils/errors.ts';

const notFound: RequestHandler = (req, _res, next) => {
  next(new NotFoundError('Route not found'));
};

export default notFound;
