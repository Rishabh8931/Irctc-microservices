import http from "node:http";
import https from "node:https";
import type { RequestHandler } from "express";
import { AppError } from "../../../shared/dist/http/errors.js";
import { getRequestId } from "../../../shared/dist/messaging/request-context.js";
import { config } from "../config/config.ts";
import logger from "../config/logger.ts";
import { CircuitBreaker, getCircuitBreaker } from "../services/proxy.ts";
import type { ServiceRouteConfig } from "../services/services.ts";

export interface CreateServiceProxyOptions {
  circuitBreaker?: CircuitBreaker;
}

// Creates a streaming HTTP/HTTPS reverse-proxy handler protected by a per-service CircuitBreaker.
export function createServiceProxy(
  route: ServiceRouteConfig,
  options: CreateServiceProxyOptions = {},
): RequestHandler {
  const targetUrl = new URL(route.target);
  const transport = targetUrl.protocol === "https:" ? https : http;
  const breaker =
    options.circuitBreaker ?? getCircuitBreaker(route.serviceName);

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
      headers["x-request-id"] = requestId;
    }

    if (req.ip) {
      const prior = req.headers["x-forwarded-for"];
      headers["x-forwarded-for"] =
        typeof prior === "string" && prior.length > 0
          ? `${prior}, ${req.ip}`
          : req.ip;
    }
    headers["x-forwarded-proto"] = req.protocol;
    if (req.headers.host) {
      headers["x-forwarded-host"] = req.headers.host;
    }
    // Verified userId & role aage microservices ko bhejte hain; agar verified nahi hai toh header delete kar dete hain
    // taaki koi client fake x-user-id ya x-user-role: ADMIN header spoof na kar sake.
    if (req.userId) {
      headers["x-user-id"] = req.userId;
    } else {
      delete headers["x-user-id"];
    }

    if (req.userRole) {
      headers["x-user-role"] = req.userRole;
    } else {
      delete headers["x-user-role"];
    }

    let clientAborted = false;
    const startedAt = Date.now();

    // Run the upstream proxy call inside CircuitBreaker.execute (fails fast with 503 if open).
    breaker
      .execute(
        () =>
          new Promise<void>((resolve, reject) => {
            logger.debug("Forwarding request upstream", {
              serviceName: route.serviceName,
              method: req.method,
              path: upstreamPath,
              target: route.target,
              userId: req.userId,
            });

            // Open the upstream request and pipe its status, headers (including Set-Cookie), and body back to the client.
            const proxyReq = transport.request(
              {
                protocol: targetUrl.protocol,
                hostname: targetUrl.hostname,
                port:
                  targetUrl.port ||
                  (targetUrl.protocol === "https:" ? 443 : 80),
                method: req.method,
                path: upstreamPath,
                headers,
              },
              (proxyRes) => {
                const statusCode = proxyRes.statusCode ?? 502;
                const durationMs = Date.now() - startedAt;

                if (!res.headersSent) {
                  res.writeHead(statusCode, proxyRes.headers);
                  proxyRes.pipe(res);
                }

                // Treat 5xx upstream responses as service failures; 2xx/3xx/4xx mean the upstream is healthy.
                if (statusCode >= 500) {
                  logger.warn("Upstream returned 5xx response", {
                    serviceName: route.serviceName,
                    method: req.method,
                    path: upstreamPath,
                    statusCode,
                    durationMs,
                  });
                  reject(
                    new AppError(
                      `Upstream ${route.serviceName} responded with ${statusCode}`,
                      502,
                      "BAD_GATEWAY",
                    ),
                  );
                } else {
                  logger.debug("Upstream response received", {
                    serviceName: route.serviceName,
                    method: req.method,
                    path: upstreamPath,
                    statusCode,
                    durationMs,
                  });
                  resolve();
                }
              },
            );

            // Abort hung upstream calls after PROXY_TIMEOUT_MS and trigger 504 GATEWAY_TIMEOUT.
            proxyReq.setTimeout(config.proxy.timeoutMs, () => {
              logger.warn("Upstream request timed out", {
                serviceName: route.serviceName,
                method: req.method,
                path: upstreamPath,
                timeoutMs: config.proxy.timeoutMs,
                durationMs: Date.now() - startedAt,
              });
              proxyReq.destroy(
                new AppError(
                  `Upstream ${route.serviceName} timed out`,
                  504,
                  "GATEWAY_TIMEOUT",
                ),
              );
            });

            // Reject on socket/timeout errors so execute() records the failure and forwards 504/502.
            proxyReq.on("error", (error) => {
              if (res.headersSent) {
                res.destroy(error);
              }

              if (error instanceof AppError) {
                reject(error);
                return;
              }

              if (!clientAborted) {
                logger.error("Upstream connection failed", {
                  serviceName: route.serviceName,
                  method: req.method,
                  path: upstreamPath,
                  target: route.target,
                  durationMs: Date.now() - startedAt,
                  error: error instanceof Error ? error.message : String(error),
                });
              }

              reject(
                new AppError(
                  `Upstream ${route.serviceName} is unavailable`,
                  502,
                  "BAD_GATEWAY",
                  { cause: error },
                ),
              );
            });

            // Clean up upstream socket if the client disconnects mid-request without tripping the breaker.
            req.on("aborted", () => {
              clientAborted = true;
              logger.warn("Client aborted upstream request", {
                serviceName: route.serviceName,
                method: req.method,
                path: upstreamPath,
                durationMs: Date.now() - startedAt,
              });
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
