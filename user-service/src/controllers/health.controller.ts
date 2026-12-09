import type { RequestHandler } from 'express';
import { ApiResponse } from '../utils/api-response.ts';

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
