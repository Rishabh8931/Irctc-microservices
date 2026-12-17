import type { RequestHandler } from 'express';
import { ApiResponse } from '../../../shared/dist/http/api-response.js';

export const getHealth: RequestHandler = (_req, res) => {
  res.status(200).json(
    ApiResponse.ok(
      {
      status: 'ok',
      timestamp: new Date().toISOString(),
      },
      { message: 'Health check successful' },
    ),
  );
};
