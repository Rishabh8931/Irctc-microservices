import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

import type { Request, Response, NextFunction } from 'express';
import type { KafkaMessage } from 'kafkajs';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

export interface AxiosRequestConfigLike {
  headers: {
    set?: (name: string, value: string) => unknown;
    [key: string]: unknown;
  };
}

export interface AxiosLike {
  interceptors: {
    request: {
      use: (onFulfilled?: ((value: any) => any) | null) => number;
    };
  };
}

// Supported RBAC roles across all IRCTC microservices.
export type UserRole = 'USER' | 'ADMIN';

export const USER_ROLES: readonly UserRole[] = ['USER', 'ADMIN'] as const;

export function isUserRole(value: unknown): value is UserRole {
  return value === 'USER' || value === 'ADMIN';
}

// Authenticated user metadata forwarded from api-gateway to downstream services.
export interface UserContext {
  userId: string;
  role?: UserRole;
}

interface RequestContext {
  requestId: string;
  user?: UserContext;
}

const storage = new AsyncLocalStorage<RequestContext>();

const HEADER = 'x-request-id';
const USER_ID_HEADER = 'x-user-id';
const USER_ROLE_HEADER = 'x-user-role';

const VALID_ID = /^[A-Za-z0-9._:-]{1,128}$/;

export const getRequestId = (): string | undefined => {
  return storage.getStore()?.requestId;
};

// Returns the authenticated user's { userId, role } stored in the current request's AsyncLocalStorage.
export const getUserContext = (): UserContext | undefined => {
  return storage.getStore()?.user;
};

// Updates the current request's user context inside AsyncLocalStorage (used by api-gateway after JWT verification).
export const setUserContext = (user: UserContext): void => {
  const store = storage.getStore();
  if (store) {
    store.user = user;
  }
};

/**
 * Express middleware: adopt or create the id, expose it,
 * capture forwarded user context (`x-user-id` & `x-user-role`), and run the request inside AsyncLocalStorage.
 */
export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.headers[HEADER];

  const requestId =
    typeof incoming === 'string' && VALID_ID.test(incoming)
      ? incoming
      : randomUUID();

  const incomingUserId = req.headers[USER_ID_HEADER];
  const incomingRole = req.headers[USER_ROLE_HEADER];
  const parsedRole =
    typeof incomingRole === 'string' ? incomingRole.trim().toUpperCase() : undefined;

  const user: UserContext | undefined =
    typeof incomingUserId === 'string' && incomingUserId.trim().length > 0
      ? {
          userId: incomingUserId.trim(),
          ...(isUserRole(parsedRole) ? { role: parsedRole } : {}),
        }
      : undefined;

  req.requestId = requestId;

  // Forward request ID to downstream services.
  req.headers[HEADER] = requestId;

  res.setHeader(HEADER, requestId);

  storage.run({ requestId, ...(user ? { user } : {}) }, next);
}

/**
 * Run any function (e.g. a Kafka handler) inside a context.
 */
export function runWithRequestId<T>(
  requestId: string | undefined,
  fn: () => T,
): T {
  return storage.run(
    { requestId: requestId || randomUUID() },
    fn,
  );
}

/**
 * Axios: attach the current request ID to outgoing requests.
 */
export function attachToAxios<TAxios extends AxiosLike>(
  axiosInstance: TAxios,
): TAxios {
  axiosInstance.interceptors.request.use((config: AxiosRequestConfigLike) => {
    const id = getRequestId();

    if (id) {
      if (typeof config.headers.set === 'function') {
        config.headers.set(HEADER, id);
      } else {
        config.headers[HEADER] = id;
      }
    }

    return config;
  });

  return axiosInstance;
}

/**
 * Kafka: headers carrying the current request ID.
 */
export function kafkaHeaders(
  extra: Record<string, string | Buffer> = {},
): Record<string, string | Buffer> {
  const id = getRequestId();

  return id ? { ...extra, [HEADER]: id } : extra;
}

/**
 * Kafka: read the request ID back from message headers.
 */
export function requestIdFromKafka(
  message: KafkaMessage,
): string | undefined {
  const value = message.headers?.[HEADER];

  if (value === undefined || value === null) {
    return undefined;
  }

  return Array.isArray(value)
    ? value[0]?.toString()
    : value.toString();
}

