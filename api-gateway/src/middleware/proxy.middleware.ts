import http from 'node:http';
import https from 'node:https';
import type { RequestHandler } from 'express';
import { AppError } from '../../../shared/dist/http/errors.js';
import { getRequestId } from '../../../shared/dist/messaging/request-context.js';
import { config } from '../config/config.ts';
import type { ServiceRouteConfig } from '../services/services.ts';

// Creates a streaming HTTP/HTTPS reverse-proxy handler for a single downstream service route.
export function createServiceProxy(route: ServiceRouteConfig): RequestHandler {
  const targetUrl = new URL(route.target);
  const transport = targetUrl.protocol === 'https:' ? https : http;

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
        if (res.headersSent) {
          return;
        }

        res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
        proxyRes.pipe(res);
      },
    );

    // Abort hung upstream calls after PROXY_TIMEOUT_MS and return 504 GATEWAY_TIMEOUT.
    proxyReq.setTimeout(config.proxy.timeoutMs, () => {
      proxyReq.destroy(
        new AppError(`Upstream ${route.serviceName} timed out`, 504, 'GATEWAY_TIMEOUT'),
      );
    });

    // Forward upstream socket/connection errors to centralized errorHandler (502 BAD_GATEWAY).
    proxyReq.on('error', (error) => {
      if (res.headersSent) {
        res.destroy(error);
        return;
      }

      if (error instanceof AppError) {
        next(error);
        return;
      }

      next(
        new AppError(
          `Upstream ${route.serviceName} is unavailable`,
          502,
          'BAD_GATEWAY',
          { cause: error },
        ),
      );
    });

    // Clean up upstream socket if the client disconnects mid-request, and stream request body without buffering.
    req.on('aborted', () => {
      proxyReq.destroy();
    });

    req.pipe(proxyReq);
  };
}
