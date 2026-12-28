import { notFoundHandler } from '../../../shared/dist/http/middleware.js';

// Shared 404 handler: agar koi unknown route hit ho toh use NotFoundError banakar errorHandler ko pass kar deta hai.
export default notFoundHandler;
