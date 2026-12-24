import http from 'node:http';
import https from 'node:https';
import type { RequestHandler } from 'express';
import { AppError } from '../../../shared/dist/http/errors.js';
import { getRequestId } from '../../../shared/dist/messaging/request-context.js';
import { config } from '../config/config.ts';
import { CircuitBreaker, getCircuitBreaker } from '../services/proxy.ts';
import type { ServiceRouteConfig } from '../services/services.ts';

export interface CreateServiceProxyOptions {
  circuitBreaker?: CircuitBreaker;
}

// Creates a streaming HTTP/HTTPS reverse-proxy handler protected by a per-service CircuitBreaker.
export function createServiceProxy(
  route: ServiceRouteConfig,
  options: CreateServiceProxyOptions = {},
): RequestHandler {
  const targetUrl = new URL(route.target);
  const transport = targetUrl.protocol === 'https:' ? https : http;
  const breaker = options.circuitBreaker ?? getCircuitBreaker(route.serviceName);

  return (req, res, next) => {
    // Preserve full path + query string and rewrite Host header to match the upstream target.
    const upstreamPath = req.originalUrl || req.url;
    const headers: http.OutgoingHttpHeaders = {
      ...req.headers,
      host: targetUrl.host,
    };

    // Propagate correlation ID (x-request-id), client proxy headers, and verified x-user-id upstream.
    const requestId = getRequestId();
    if (requestId) {
      headers['x-request-id'] = requestId;
    }

    if (req.ip) {
      const prior = req.headers['x-forwarded-for'];
      headers['x-forwarded-for'] =
        typeof prior === 'string' && prior.length > 0 ? `${prior}, ${req.ip}` : req.ip;
    }
    headers['x-forwarded-proto'] = req.protocol;
    if (req.headers.host) {
      headers['x-forwarded-host'] = req.headers.host;
    }
    if (req.userId) {
      headers['x-user-id'] = req.userId;
    }

    let clientAborted = false;

    // Run the upstream proxy call inside CircuitBreaker.execute (fails fast with 503 if open).
    breaker
      .execute(
        () =>
          new Promise<void>((resolve, reject) => {
            // Open the upstream request and pipe its status, headers (including Set-Cookie), and body back to the client.
            const proxyReq = transport.request(
              {
                protocol: targetUrl.protocol,
                hostname: targetUrl.hostname,
                port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
                method: req.method,
                path: upstreamPath,
                headers,
              },
              (proxyRes) => {
                const statusCode = proxyRes.statusCode ?? 502;

                if (!res.headersSent) {
                  res.writeHead(statusCode, proxyRes.headers);
                  proxyRes.pipe(res);
                }

                // Treat 5xx upstream responses as service failures; 2xx/3xx/4xx mean the upstream is healthy.
                if (statusCode >= 500) {
                  reject(
                    new AppError(
                      `Upstream ${route.serviceName} responded with ${statusCode}`,
                      502,
                      'BAD_GATEWAY',
                    ),
                  );
                } else {
                  resolve();
                }
              },
            );

            // Abort hung upstream calls after PROXY_TIMEOUT_MS and trigger 504 GATEWAY_TIMEOUT.
            proxyReq.setTimeout(config.proxy.timeoutMs, () => {
              proxyReq.destroy(
                new AppError(`Upstream ${route.serviceName} timed out`, 504, 'GATEWAY_TIMEOUT'),
              );
            });

            // Reject on socket/timeout errors so execute() records the failure and forwards 504/502.
            proxyReq.on('error', (error) => {
              if (res.headersSent) {
                res.destroy(error);
              }

              if (error instanceof AppError) {
                reject(error);
                return;
              }

              reject(
                new AppError(
                  `Upstream ${route.serviceName} is unavailable`,
                  502,
                  'BAD_GATEWAY',
                  { cause: error },
                ),
              );
            });

            // Clean up upstream socket if the client disconnects mid-request without tripping the breaker.
            req.on('aborted', () => {
              clientAborted = true;
              proxyReq.destroy();
            });

            req.pipe(proxyReq);
          }),
        { shouldCountFailure: () => !clientAborted },
      )
      .catch((error) => {
        if (!res.headersSent) {
          next(error);
        }
      });
  };
}
