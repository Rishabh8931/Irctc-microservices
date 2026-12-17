import type { RequestHandler } from 'express';
import { config } from '../config/config.ts';
import type { AuthService } from '../services/auth.service.ts';
import { ApiResponse } from '../../../shared/dist/http/api-response.js';
import asyncHandler from '../../../shared/dist/http/async-handler.js';
import { ForbiddenError, UnauthorizedError } from '../../../shared/dist/http/errors.js';
import {
  otpVerificationSchema,
  registrationValidationSchema,
} from '../utils/validations/user.validation.ts';
import { generateDeviceId } from '../utils/deviceFingerprint.ts';

export class AuthController {
  private readonly authService: Pick<
    AuthService,
    | 'sendOtp'
    | 'verifyOtp'
    | 'login'
    | 'rotateRefreshToken'
    | 'getProfile'
    | 'verifyGoogleIdToken'
  >;

  constructor(
    authService: Pick<
      AuthService,
      | 'sendOtp'
      | 'verifyOtp'
      | 'login'
      | 'rotateRefreshToken'
      | 'getProfile'
      | 'verifyGoogleIdToken'
    >,
  ) {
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

  readonly login: RequestHandler = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new UnauthorizedError(
        'Email and password are required',
        'EMAIL_PASSWORD_REQUIRED',
      );
    }

    const deviceId = generateDeviceId(req);

    const { accessToken, refreshToken, loggedInUser } =
      await this.authService.login({ email, password, deviceId });

    res.cookie('access_token', accessToken, {
      httpOnly: true,
      secure: config.app.nodeEnv === 'production',
      sameSite: 'strict',
      maxAge: config.authTokens.accessTokenTtlSeconds * 1000,
    });
    
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: config.app.nodeEnv === 'production',
      sameSite: 'strict',
      maxAge: config.authTokens.refreshTokenTtlSeconds * 1000,
    });

    res.status(200).json(
      ApiResponse.ok(loggedInUser, { message: 'Login successful' }),
    );
  });

  readonly rotateRefreshToken: RequestHandler = asyncHandler(async (req, res) => {
    const refreshToken = req.cookies?.refresh_token;

    if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
      throw new ForbiddenError(
        'Session has been expired or refresh token has been revoked',
        'REFRESH_TOKEN_MISSING',
      );
    }

    const deviceId = generateDeviceId(req);

    const {accessToken, refreshToken: newRefreshToken, loggedInUser } =
      await this.authService.rotateRefreshToken(refreshToken, deviceId);


    res.cookie('access_token', accessToken, {
      httpOnly: true,
      secure: config.app.nodeEnv === 'production',
      sameSite: 'strict',
      maxAge: config.authTokens.accessTokenTtlSeconds * 1000,
    });

    res.cookie('refresh_token', newRefreshToken, {
      httpOnly: true,
      secure: config.app.nodeEnv === 'production',
      sameSite: 'strict',
      maxAge: config.authTokens.refreshTokenTtlSeconds * 1000,
    });

    res.status(200).json(
      ApiResponse.ok(loggedInUser, { message: 'Refresh token rotated successfully' }),
    );
  });

  readonly getProfile: RequestHandler = asyncHandler(async (req, res) => {
    const accessToken = req.cookies?.access_token;
    if (typeof accessToken !== 'string' || accessToken.length === 0) {
      throw new UnauthorizedError(
        'Access token is required',
        'ACCESS_TOKEN_REQUIRED',
      );
    }

    const user = await this.authService.getProfile(accessToken);
    res.status(200).json(
      ApiResponse.ok(user, { message: 'Profile retrieved successfully' }),
    );
  });

  readonly verifyGoogleIdToken: RequestHandler = asyncHandler(async (req, res) => {
    const { idToken } = req.body;

    if (typeof idToken !== 'string' || idToken.length === 0) {
      throw new UnauthorizedError(
        'Google ID token is required',
        'GOOGLE_ID_TOKEN_REQUIRED',
      );
    }

    const { accessToken, refreshToken, loggedInUser } =
      await this.authService.verifyGoogleIdToken(
        idToken,
        generateDeviceId(req),
      );

    res.cookie('access_token', accessToken, {
      httpOnly: true,
      secure: config.app.nodeEnv === 'production',
      sameSite: 'strict',
      maxAge: config.authTokens.accessTokenTtlSeconds * 1000,
    });

    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: config.app.nodeEnv === 'production',
      sameSite: 'strict',
      maxAge: config.authTokens.refreshTokenTtlSeconds * 1000,
    });

    res.status(200).json(
      ApiResponse.ok(loggedInUser, { message: 'Google login successful' }),
    );
  });

  

}
