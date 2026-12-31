import {
  AppErrors,
  UnauthorizedError,
} from '../../../shared/dist/http/errors.js';
import { OAuth2Client } from "google-auth-library";
import type { User } from "../generated/prisma/client.ts";
import type { UserType } from "../utils/validations/user.validation.ts";
import type { UserRepository } from "../repository/user.repository.ts";
import type { OtpGenerator } from "../utils/otp.ts";
import type { PasswordService } from "../utils/password.ts";
import type {
  LoginCredentials,
  PendingRegistrationMetadata,
  VerifiedUser,
  LoggedInUserType,
  GoogleUser,
} from "../types/auth.ts";
import type { AuthTokenService } from "../utils/auth.ts";
import type { RedisService } from "../config/redis.ts";
import type { notificationProducer } from '../kafka/producer/notification.producer.ts';
import { config } from "../config/config.ts";
import logger from "../config/logger.ts";
import { cacheUserProfile, toVerifiedUser } from "../utils/user-cache.ts";

export type { PendingRegistrationMetadata } from "../types/auth.ts";


const googleOAuthClient = new OAuth2Client();

interface AuthServiceDependencies {
  userRepository: UserRepository;
  passwordService: Pick<PasswordService, "hashPassword" | "verifyPassword">;
  otpGenerator: Pick<
    OtpGenerator,
    "generate" | "generateAndStoreOtp" | "verifyOtp"
  >;
  authTokenService: Pick<
    AuthTokenService,
    | "generateAccessToken"
    | "generateRefreshToken"
    | "verifyAccessToken"
    | "verifyRefreshToken"
  >;
  redis: Pick<
    RedisService,
    "storeTokens" | "get" | "del" | "set" | "rotateStoredToken"
  >;
 notificationProducer: typeof notificationProducer;
}

export class AuthService {
  private readonly userRepository: UserRepository;
  private readonly passwordService: AuthServiceDependencies["passwordService"];
  private readonly otpGenerator: AuthServiceDependencies["otpGenerator"];
private readonly notificationProducer: AuthServiceDependencies["notificationProducer"];
  private readonly authTokenService: AuthServiceDependencies["authTokenService"];
  private readonly redis: AuthServiceDependencies["redis"];


  constructor(dependencies: AuthServiceDependencies) {
    this.userRepository = dependencies.userRepository;
    this.passwordService = dependencies.passwordService;
    this.otpGenerator = dependencies.otpGenerator;
    this.notificationProducer = dependencies.notificationProducer;
    this.authTokenService = dependencies.authTokenService;
    this.redis = dependencies.redis;
  }

  async sendOtp(userData: UserType): Promise<{ otpSessionId: string }> {
    const existingUser = await this.userRepository.findByEmail(userData.email);

    if (existingUser) {
      throw new AppErrors(
        "A user with this email already exists",
        409,
        "USER_ALREADY_EXISTS",
      );
    }
    const passwordHash = await this.passwordService.hashPassword(
      userData.password,
    );

    const pendingRegistration: PendingRegistrationMetadata = {
      firstName: userData.firstName,
      lastName: userData.lastName,
      email: userData.email,
      passwordHash,
    };

    const { otp, otpSessionId } =
      await this.otpGenerator.generateAndStoreOtp(pendingRegistration);

    const ttlMinutes = Math.ceil(config.otp.ttlSeconds / 60);

    try {
      await this.notificationProducer.sendOtpEmail(userData.email, otp, ttlMinutes);
    } catch (error) {
      throw new AppErrors(
        "Unable to send verification code",
        502,
        "OTP_SEND_UNSUCCESSFULL",
        { cause: error },
      );
    }

    logger.info("Registration OTP dispatched", { email: userData.email, ttlMinutes });
    return { otpSessionId };
  }

  async verifyOtp(otpSessionId: string, otp: string): Promise<VerifiedUser> {
    const pendingRegistration = await this.otpGenerator.verifyOtp(
      otpSessionId,
      otp,
    );

    const user = await this.userRepository.create({
      firstName: pendingRegistration.firstName,
      lastName: pendingRegistration.lastName,
      email: pendingRegistration.email,
      passwordHash: pendingRegistration.passwordHash,
      emailVerified: true,
    });

    try {
      await this.notificationProducer.sendWelcomeEmail(user.email, user.firstName);
    } catch (error) {
      throw new AppErrors(
        "Account created, but welcome email could not be sent",
        502,
        "WELCOME_EMAIL_SEND_UNSUCCESSFUL",
        { cause: error },
      );
    }

    logger.info("User verified and registered", { userId: user.id, role: user.role });
    return toVerifiedUser(user);
  }

  async login({
    email,
    password,
    deviceId,
  }: LoginCredentials): Promise<LoggedInUserType> {
    const user = await this.userRepository.findByEmail(email);

    if (!user?.password) {
      logger.warn("Login failed: account missing or password not set", { email });
      throw new AppErrors(
        "Invalid email or password",
        401,
        "INVALID_CREDENTIALS",
      );
    }

    const doesPasswordMatch = await this.passwordService.verifyPassword(
      password,
      user.password,
    );
    if (!doesPasswordMatch) {
      logger.warn("Login failed: invalid password", { userId: user.id });
      throw new AppErrors(
        "Invalid email or password",
        401,
        "INVALID_CREDENTIALS",
      );
    }

    logger.info("User logged in", { userId: user.id, role: user.role, method: "password" });
    return this.createSession(user, deviceId);
  }

  private async createSession(
    user: User,
    deviceId: string,
  ): Promise<LoggedInUserType> {
    // DB se aaya user.role access token JWT me embed karte hain (default USER / ADMIN).
    const accessToken = this.authTokenService.generateAccessToken(user.id, user.role);
    const refreshToken = this.authTokenService.generateRefreshToken(user.id);
    const { jti } = this.authTokenService.verifyRefreshToken(refreshToken);

    if (!jti) {
      throw new AppErrors(
        "Could not create refresh token",
        500,
        "REFRESH_TOKEN_GENERATION_FAILED",
      );
    }

    await this.redis.storeTokens(
      `refresh:${user.id}:${deviceId}`,
      jti,
      config.authTokens.refreshTokenTtlSeconds,
    );
    const safeUser = toVerifiedUser(user);
    await cacheUserProfile(this.redis, safeUser);

    return {
      accessToken,
      refreshToken,
      loggedInUser: safeUser,
    };
  }

  async rotateRefreshToken(
    refreshToken: string,
    deviceId: string,
  ): Promise<LoggedInUserType> {
    const tokenPayload = this.authTokenService.verifyRefreshToken(refreshToken);
    if (!tokenPayload.jti) {
      throw new UnauthorizedError(
        "Invalid or expired refresh token",
        "INVALID_REFRESH_TOKEN",
      );
    }

    const refreshTokenKey = `refresh:${tokenPayload.userId}:${deviceId}`;
    const storedTokenId = await this.redis.get(refreshTokenKey);
    if (storedTokenId !== tokenPayload.jti) {
      logger.warn("Refresh token rejected: missing or revoked in Redis", {
        userId: tokenPayload.userId,
      });
      throw new UnauthorizedError(
        "Session has been expired or refresh token has been revoked",
        "REFRESH_TOKEN_REVOKED",
      );
    }

    const user = await this.userRepository.findById(tokenPayload.userId);
    if (!user || !user.emailVerified) {
      throw new UnauthorizedError(
        "Invalid or expired refresh token",
        "INVALID_REFRESH_TOKEN",
      );
    }

    // Refresh par DB se fresh user fetch hota hai, isliye updated role naye access token me aa jata hai.
    const accessToken = this.authTokenService.generateAccessToken(user.id, user.role);
    const nextRefreshToken = this.authTokenService.generateRefreshToken(user.id);
    const nextTokenPayload =
      this.authTokenService.verifyRefreshToken(nextRefreshToken);

    if (!nextTokenPayload.jti) {
      throw new AppErrors(
        "Could not create refresh token",
        500,
        "REFRESH_TOKEN_GENERATION_FAILED",
      );
    }

    const rotated = await this.redis.rotateStoredToken(
      refreshTokenKey,
      tokenPayload.jti,
      nextTokenPayload.jti,
      config.authTokens.refreshTokenTtlSeconds,
    );
    if (!rotated) {
      throw new UnauthorizedError(
        "Refresh token has been revoked or already used",
        "REFRESH_TOKEN_REVOKED",
      );
    }

    const profile = toVerifiedUser(user);
    await cacheUserProfile(this.redis, profile);
    logger.info("Refresh token rotated", { userId: user.id, role: user.role });

    return {
      accessToken,
      refreshToken: nextRefreshToken,
      loggedInUser: profile,
    };
  }

  async verifyGoogleIdToken(
    idToken: string,
    deviceId: string,
  ): Promise<LoggedInUserType> {
    const clientId = config.google.clientId;
    if (!clientId) {
      throw new AppErrors(
        "Google authentication is not configured",
        500,
        "GOOGLE_AUTH_NOT_CONFIGURED",
      );
    }

    const ticket = await googleOAuthClient.verifyIdToken({
      idToken,
      audience: clientId,
    });
    const payload = ticket.getPayload();

    if (
      !payload?.sub ||
      !payload.iss ||
      !payload.email ||
      payload.email_verified !== true
    ) {
      throw new UnauthorizedError(
        "Google ID token does not contain a verified email",
        "INVALID_GOOGLE_ID_TOKEN",
      );
    }

  const googleUser: GoogleUser = {
    email: payload.email,
    firstName: payload.given_name,
    lastName: payload.family_name,
    provider: payload.iss
      .replace(/^https?:\/\//i, "")
      .replace(/\/$/, "")
      .toLowerCase(),
    emailIsVerified: payload.email_verified,
    providerId: payload.sub,
    };

    const { user, isNewUser } =
      await this.userRepository.authProviderRepo(googleUser);

    if (isNewUser) {
      try {
        await this.notificationProducer.sendWelcomeEmail(
          user.email,
          user.firstName,
        );
      } catch (error) {
        logger.warn("Failed to publish welcome email for Google sign-up", {
          userId: user.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    logger.info("Google sign-in verified", {
      userId: user.id,
      role: user.role,
      isNewUser,
    });
    return this.createSession(user, deviceId);
  }
}
