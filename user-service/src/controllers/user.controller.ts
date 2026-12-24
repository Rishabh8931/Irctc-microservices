import type { RequestHandler } from 'express';
import { ApiResponse } from '../../../shared/dist/http/api-response.js';
import asyncHandler from '../../../shared/dist/http/async-handler.js';
import { UnauthorizedError } from '../../../shared/dist/http/errors.js';
import { getUserContext } from '../../../shared/dist/messaging/request-context.js';
import { config } from '../config/config.ts';
import type { UserService } from '../services/user.service.ts';
import { generateDeviceId } from '../utils/deviceFingerprint.ts';
import { updateProfileSchema } from '../utils/validations/user.validation.ts';

function getAuthenticatedUserId(): string {
  const userContext = getUserContext();
  if (!userContext?.userId) {
    throw new UnauthorizedError(
      'Access token is required',
      'ACCESS_TOKEN_REQUIRED',
    );
  }
  return userContext.userId;
}

export class UserController {
  private readonly userService: Pick<
    UserService,
    'getProfile' | 'updateProfile' | 'deleteProfile'
  >;

  constructor(
    userService: Pick<
      UserService,
      'getProfile' | 'updateProfile' | 'deleteProfile'
    >,
  ) {
    this.userService = userService;
  }

  readonly getProfile: RequestHandler = asyncHandler(async (_req, res) => {
    const userId = getAuthenticatedUserId();
    const user = await this.userService.getProfile(userId);

    res.status(200).json(
      ApiResponse.ok(user, { message: 'Profile retrieved successfully' }),
    );
  });

  readonly updateProfile: RequestHandler = asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId();
    const profileData = updateProfileSchema.parse(req.body);
    const updatedUser = await this.userService.updateProfile(userId, profileData);

    res.status(200).json(
      ApiResponse.ok(updatedUser, { message: 'Profile updated successfully' }),
    );
  });

  readonly deleteProfile: RequestHandler = asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId();
    await this.userService.deleteProfile(userId, generateDeviceId(req));

    const cookieOptions = {
      httpOnly: true,
      secure: config.app.nodeEnv === 'production',
      sameSite: 'strict' as const,
    };
    res.clearCookie('access_token', cookieOptions);
    res.clearCookie('refresh_token', cookieOptions);

    res.status(200).json(
      ApiResponse.ok(null, { message: 'Profile deleted successfully' }),
    );
  });
}
