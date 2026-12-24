import { notFoundHandler } from '../../../shared/dist/http/middleware.js';

// Shared 404 middleware that forwards unmatched routes to errorHandler as NotFoundError.
export default notFoundHandler;

