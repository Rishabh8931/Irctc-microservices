import { Router, type RequestHandler } from 'express';
import { ApiResponse } from '../../../shared/dist/http/api-response.js';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';
import { redisService } from '../config/redis.ts';
import { serviceRoutes, type ServiceRouteConfig } from '../services/services.ts';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import { createServiceProxy } from '../middleware/proxy.middleware.ts';
import { apiLimiter } from '../middleware/rate-limit.middleware.ts';
import { getAllCircuitBreakerStatuses } from '../services/proxy.ts';

export interface CreateGatewayRouterOptions {
  routes?: readonly ServiceRouteConfig[];
  authMiddleware?: RequestHandler;
  rateLimiter?: RequestHandler;
}

// Builds the gateway router: health check -> rate limiter -> auth (if protected) -> upstream proxy.
export function createGatewayRouter(options: CreateGatewayRouterOptions = {}): Router {
  const routes = options.routes ?? serviceRoutes;
  const authMiddleware = options.authMiddleware ?? requireAuth;
  const rateLimiter = options.rateLimiter ?? apiLimiter;
  const router = Router();

  // Mounted before apiLimiter so orchestrator health probes are never rate-limited.
  router.get('/health', (_req, res) => {
    res.status(200).json(
      ApiResponse.ok({
        status: 'ok',
        service: config.app.name,
        redisConnected: redisService.getClient().isReady,
        routes: routes.map((route) => route.prefix),
        circuitBreakers: getAllCircuitBreakerStatuses(),
      }),
    );
  });

  // Enforce gateway-wide IP rate limit on all downstream API routes.
  router.use(rateLimiter);

  // Mount upstream proxy handlers without parsing JSON bodies so streams pass through intact.
  // Agar route par allowedRoles set hai (jaise /admins -> ['ADMIN']), toh authMiddleware ke baad requireRoles guard bhi lagta hai.
  for (const route of routes) {
    const handlers: RequestHandler[] = route.requiresAuth
      ? [
          authMiddleware,
          ...(route.allowedRoles?.length ? [requireRoles(...route.allowedRoles)] : []),
          createServiceProxy(route),
        ]
      : [createServiceProxy(route)];
    router.use(route.prefix, ...handlers);
  }

  logger.debug('Gateway routes registered', {
    routes: routes.map((route) => ({
      prefix: route.prefix,
      serviceName: route.serviceName,
      target: route.target,
      requiresAuth: route.requiresAuth,
    })),
  });

  return router;
}

const gatewayRouter = createGatewayRouter();

export default gatewayRouter;
