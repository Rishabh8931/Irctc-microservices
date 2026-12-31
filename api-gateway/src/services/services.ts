import type { UserRole } from '../../../shared/dist/messaging/request-context.js';
import { config } from '../config/config.ts';

export interface ServiceRouteConfig {
  readonly prefix: string;
  readonly target: string;
  readonly serviceName: string;
  readonly requiresAuth: boolean;
  // Optional RBAC allowlist: agar set ho toh sirf listed roles hi is route prefix ko access kar sakte hain.
  readonly allowedRoles?: readonly UserRole[];
}

/**
 * Declarative upstream routing table used by the API gateway proxy layer.
 */
export const serviceRoutes: readonly ServiceRouteConfig[] = Object.freeze([
// Public auth routes (login, OTP, Google OAuth, refresh rotation) — no JWT required beforehand.
  Object.freeze({
    prefix: '/api/v1/auth',
    target: config.services.user,
    serviceName: 'user-service',
    requiresAuth: false,
  }),
  // Protected user profile routes — gateway enforces JWT before forwarding to user-service.
  Object.freeze({
    prefix: '/api/v1/users',
    target: config.services.user,
    serviceName: 'user-service',
    requiresAuth: true,
  }),
  // Public train search & station autocomplete routes.
  Object.freeze({
    prefix: '/search',
    target: config.services.search,
    serviceName: 'search-service',
    requiresAuth: false,
  }),
  // Public seat availability & coach layout routes.
  Object.freeze({
    prefix: '/inventory',
    target: config.services.inventory,
    serviceName: 'inventory-service',
    requiresAuth: false,
  }),
  // Protected ticket booking & payment verification routes.
  Object.freeze({
    prefix: '/bookings',
    target: config.services.booking,
    serviceName: 'booking-service',
    requiresAuth: true,
  }),
  // Protected admin management routes — JWT ke sath ADMIN role hona zaroori hai (403 otherwise).
  Object.freeze({
    prefix: '/admins',
    target: config.services.admin,
    serviceName: 'admin-service',
    requiresAuth: true,
    allowedRoles: Object.freeze(['ADMIN'] as const),
  }),
]);

