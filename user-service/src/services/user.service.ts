import { UnauthorizedError } from '../../../shared/dist/http/errors.js';
import logger from '../config/logger.ts';
import type { RedisService } from '../config/redis.ts';
import type { UserRepository } from '../repository/user.repository.ts';
import type { VerifiedUser } from '../types/auth.ts';
import {
  cacheUserProfile,
  invalidateCachedUser,
  readCachedUserProfile,
  toVerifiedUser,
} from '../utils/user-cache.ts';
import type { UpdateProfileData } from '../utils/validations/user.validation.ts';

export interface UserServiceDependencies {
  userRepository: Pick<UserRepository, 'findById' | 'updateProfile' | 'deleteById'>;
  redis: Pick<RedisService, 'get' | 'set' | 'del'>;
}

export class UserService {
  private readonly userRepository: UserServiceDependencies['userRepository'];
  private readonly redis: UserServiceDependencies['redis'];

  constructor(dependencies: UserServiceDependencies) {
    this.userRepository = dependencies.userRepository;
    this.redis = dependencies.redis;
  }

  async getProfile(userId: string): Promise<VerifiedUser> {
    const cachedProfile = await readCachedUserProfile(this.redis, userId);
    if (cachedProfile) {
      logger.debug('User profile cache hit', { userId });
      return cachedProfile;
    }

    logger.debug('User profile cache miss; querying DB', { userId });
    const user = await this.userRepository.findById(userId);
    if (!user || !user.emailVerified) {
      throw new UnauthorizedError(
        'Invalid or expired access token',
        'INVALID_ACCESS_TOKEN',
      );
    }

    const profile = toVerifiedUser(user);
    await cacheUserProfile(this.redis, profile);
    return profile;
  }

  async updateProfile(
    userId: string,
    data: UpdateProfileData,
  ): Promise<VerifiedUser> {
    const existingUser = await this.userRepository.findById(userId);
    if (!existingUser || !existingUser.emailVerified) {
      throw new UnauthorizedError(
        'Invalid or expired access token',
        'INVALID_ACCESS_TOKEN',
      );
    }

    const updatedUser = await this.userRepository.updateProfile(userId, data);
    if (!updatedUser || !updatedUser.emailVerified) {
      throw new UnauthorizedError(
        'Invalid or expired access token',
        'INVALID_ACCESS_TOKEN',
      );
    }

    const profile = toVerifiedUser(updatedUser);
    await cacheUserProfile(this.redis, profile);
    logger.info('User profile updated', { userId });
    return profile;
  }

  async deleteProfile(userId: string, deviceId?: string): Promise<void> {
    const deleted = await this.userRepository.deleteById(userId);
    if (!deleted) {
      throw new UnauthorizedError(
        'Invalid or expired access token',
        'INVALID_ACCESS_TOKEN',
      );
    }

    await invalidateCachedUser(this.redis, userId, deviceId);
    logger.info('User profile deleted', { userId });
  }
}
