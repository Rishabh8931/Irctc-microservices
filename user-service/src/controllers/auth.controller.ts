import type { RequestHandler } from 'express';
import { config } from '../config/config.ts';
import type { AuthService } from '../services/auth.service.ts';
import { ApiResponse } from '../utils/api-response.ts';
import asyncHandler from '../utils/asyncHandler.ts';
import { UnauthorizedError } from '../utils/errors.ts';
import {
  otpVerificationSchema,
  registrationValidationSchema,
} from '../utils/validations/user.validation.ts';

export class AuthController {
  private readonly authService: Pick<AuthService, 'sendOtp' | 'verifyOtp'>;

  constructor(authService: Pick<AuthService, 'sendOtp' | 'verifyOtp'>) {
    this.authService = authService;
  }

  readonly sendOtp: RequestHandler = asyncHandler(async (req, res) => {
    const userData = registrationValidationSchema.parse(req.body);
    const { otpSessionId } = await this.authService.sendOtp(userData);

    res.cookie('otp_session_id', otpSessionId, {
      httpOnly: true,
      secure: config.app.nodeEnv === 'production',
      sameSite: 'strict',
      maxAge: config.otp.ttlSeconds * 1000,
    });

    res.status(202).json(
      ApiResponse.accepted(null, { message: 'Verification code sent' }),
    );
  });

  readonly verifyOtp: RequestHandler = asyncHandler(async (req, res) => {
    const { otp } = otpVerificationSchema.parse(req.body);
    const otpSessionId = req.cookies?.otp_session_id;

    if (typeof otpSessionId !== 'string' || otpSessionId.length === 0) {
      throw new UnauthorizedError(
        'OTP session is missing or expired',
        'OTP_SESSION_MISSING',
      );
    }

     const user = await this.authService.verifyOtp(otpSessionId, otp);

    res.clearCookie('otp_session_id', {
      httpOnly: true,
      secure: config.app.nodeEnv === 'production',
      sameSite: 'strict',
    });
    res.status(200).json(
      ApiResponse.ok(user, { message: 'OTP verified successfully' }),
    );
  });
}
