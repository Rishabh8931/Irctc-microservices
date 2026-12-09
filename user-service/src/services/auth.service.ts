import { AppErrors } from "../utils/errors.ts";
import type { UserType } from "../utils/validations/user.validation.ts";
import type { UserRepository } from "../repository/user.repository.ts";
import type { OtpGenerator } from "../utils/otp.ts";
import type { PasswordService } from "../utils/password.ts";
import type { PendingRegistrationMetadata, VerifiedUser } from "../types/auth.ts";

export type { PendingRegistrationMetadata } from "../types/auth.ts";

interface AuthServiceDependencies {
  userRepository: UserRepository;
  passwordService: Pick<PasswordService, "hashPassword">;
  otpGenerator: Pick<
    OtpGenerator,
    "generate" | "generateAndStoreOtp" | "verifyOtp"
  >;
  sendOtpEmail: (email: string, otp: string) => Promise<unknown>;
  sendWelcomeEmail: (email: string, name: string) => Promise<unknown>;
}

export class AuthService {
  private readonly userRepository: UserRepository;
  private readonly passwordService: AuthServiceDependencies["passwordService"];
  private readonly otpGenerator: AuthServiceDependencies["otpGenerator"];
  private readonly sendOtpEmail: AuthServiceDependencies["sendOtpEmail"];
  private readonly sendWelcomeEmail: AuthServiceDependencies["sendWelcomeEmail"];

  constructor(dependencies: AuthServiceDependencies) {
    this.userRepository = dependencies.userRepository;
    this.passwordService = dependencies.passwordService;
    this.otpGenerator = dependencies.otpGenerator;
    this.sendOtpEmail = dependencies.sendOtpEmail;
    this.sendWelcomeEmail = dependencies.sendWelcomeEmail;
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

    try {
      await this.sendOtpEmail(userData.email, otp); // dont change this email, it is used for testing purposes. The email is sent to the user in production.
    } catch (error) {
      throw new AppErrors(
        "Unable to send verification code",
        502,
        "OTP_SEND_UNSUCCESSFULL",
        { cause: error },
      );
    }

    return {otpSessionId}
  }

  async verifyOtp(
    otpSessionId: string,
    otp: string,
  ): Promise<VerifiedUser> {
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
      await this.sendWelcomeEmail(user.email, user.firstName);
    } catch (error) {
      throw new AppErrors(
        "Account created, but welcome email could not be sent",
        502,
        "WELCOME_EMAIL_SEND_UNSUCCESSFUL",
        { cause: error },
      );
    }

    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    };
  }
}
