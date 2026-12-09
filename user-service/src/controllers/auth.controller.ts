import type { RequestHandler } from 'express';
import { config } from '../config/config.ts';
import type { AuthService } from '../services/auth.service.ts';
import { ApiResponse } from '../utils/api-response.ts';
import asyncHandler from '../utils/asyncHandler.ts';
import { registrationValidationSchema } from '../utils/validations/user.validation.ts';

export function createAuthController(
  authService: Pick<AuthService, 'sendOtp'>,
): { sendOtp: RequestHandler } {
  return {
    sendOtp: asyncHandler(async (req, res) => {
      const userData = registrationValidationSchema.parse(req.body);
      const { firstName, lastName, email, password } = userData;
      const { otpSessionId } = await authService.sendOtp({
        firstName,
        lastName,
        email,
        password,
      });

      res.cookie('otp_session_id', otpSessionId, {
        httpOnly: true,
        secure: config.app.nodeEnv === 'production',
        sameSite: 'strict',
        maxAge: config.otp.ttlSeconds * 1000,
      });

      res.status(202).json(
        ApiResponse.accepted(null, { message: 'Verification code sent' }),
      );
    }),
  };
}