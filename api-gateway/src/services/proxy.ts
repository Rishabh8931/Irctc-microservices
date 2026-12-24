import { AppError } from '../../../shared/dist/http/errors.js';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';

export type CircuitBreakerState = 'open' | 'close' | 'half_close';

export interface CircuitBreakerExecuteOptions {
  shouldCountFailure?: (error: unknown) => boolean;
  now?: number;
}

export interface CircuitBreakerOptions {
  serviceName: string;
  threshold?: number;
  timeout?: number;
}

// Tracks upstream failures per service and trips to 'open' to fail fast when an upstream is unhealthy.
export class CircuitBreaker {
  public readonly serviceName: string;
  public failureCount: number;
  public readonly threshold: number;
  public readonly timeout: number;
  public state: CircuitBreakerState;

  private lastFailureTime: number;
  private halfOpenProbeInFlight: boolean;

  constructor({
    serviceName,
    threshold = config.circuitBreaker.threshold,
    timeout = config.circuitBreaker.timeoutMs,
  }: CircuitBreakerOptions) {
    if (!Number.isInteger(threshold) || threshold <= 0) {
      throw new RangeError('CircuitBreaker threshold must be a positive integer');
    }
    if (!Number.isInteger(timeout) || timeout <= 0) {
      throw new RangeError('CircuitBreaker timeout must be a positive integer');
    }

    this.serviceName = serviceName;
    this.failureCount = 0;
    this.threshold = threshold;
    this.timeout = timeout;
    this.state = 'close';
    this.lastFailureTime = 0;
    this.halfOpenProbeInFlight = false;
  }

  // Checks whether a request is allowed through, moving 'open' -> 'half_close' after cooldown.
  canRequest(now = Date.now()): boolean {
    if (this.state === 'close') {
      return true;
    }

    if (this.state === 'open') {
      if (now - this.lastFailureTime >= this.timeout) {
        this.state = 'half_close';
        this.halfOpenProbeInFlight = true;
        logger.info('Circuit breaker transitioned to half_close', {
          serviceName: this.serviceName,
        });
        return true;
      }

      return false;
    }

    // In 'half_close', allow only a single probe request until it settles.
    if (!this.halfOpenProbeInFlight) {
      this.halfOpenProbeInFlight = true;
      return true;
    }

    return false;
  }

  // Resets failure counters and closes the breaker when an upstream responds healthily.
  onSuccess(): void {
    const previousState = this.state;
    this.failureCount = 0;
    this.halfOpenProbeInFlight = false;
    this.state = 'close';

    if (previousState !== 'close') {
      logger.info('Circuit breaker closed after recovery', {
        serviceName: this.serviceName,
        previousState,
      });
    }
  }

  // Increments failures and opens the circuit if threshold is hit or a half_close probe fails.
  onFailure(now = Date.now()): void {
    this.halfOpenProbeInFlight = false;
    this.failureCount += 1;

    if (this.state === 'half_close' || this.failureCount >= this.threshold) {
      const previousState = this.state;
      this.state = 'open';
      this.lastFailureTime = now;

      if (previousState !== 'open') {
        logger.warn('Circuit breaker opened', {
          serviceName: this.serviceName,
          failureCount: this.failureCount,
          threshold: this.threshold,
          cooldownMs: this.timeout,
        });
      }
    }
  }

  // Wraps an async operation with circuit-breaker checks and records success or failure.
  async execute<T>(
    action: () => Promise<T>,
    options: CircuitBreakerExecuteOptions = {},
  ): Promise<T> {
    const now = options.now ?? Date.now();
    if (!this.canRequest(now)) {
      logger.warn('Circuit breaker rejected request', {
        serviceName: this.serviceName,
        state: this.state,
      });
      throw new AppError(
        `Upstream ${this.serviceName} is temporarily unavailable`,
        503,
        'SERVICE_UNAVAILABLE',
      );
    }

    try {
      const result = await action();
      this.onSuccess();
      return result;
    } catch (error) {
      const shouldCount = options.shouldCountFailure
        ? options.shouldCountFailure(error)
        : true;
      if (shouldCount) {
        this.onFailure(Date.now());
      } else {
        if (this.state === 'half_close') {
          this.halfOpenProbeInFlight = false;
        }
        logger.debug('Circuit breaker skipped failure count', {
          serviceName: this.serviceName,
          state: this.state,
        });
      }
      throw error;
    }
  }

  // Snapshot of current breaker metrics for /health and diagnostics.
  getStatus() {
    return {
      serviceName: this.serviceName,
      state: this.state,
      failureCount: this.failureCount,
      threshold: this.threshold,
      timeout: this.timeout,
    };
  }
}

// Registry so routes sharing the same backend service (e.g. /api/v1/auth and /api/v1/users) share one breaker.
const circuitBreakers = new Map<string, CircuitBreaker>();

export function getCircuitBreaker(serviceName: string): CircuitBreaker {
  let breaker = circuitBreakers.get(serviceName);
  if (!breaker) {
    breaker = new CircuitBreaker({ serviceName });
    circuitBreakers.set(serviceName, breaker);
  }
  return breaker;
}

export function getAllCircuitBreakerStatuses() {
  return [...circuitBreakers.values()].map((breaker) => breaker.getStatus());
}

