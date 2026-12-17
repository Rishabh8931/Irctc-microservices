import { Router } from 'express';
import { prisma } from '../config/prisma.ts';
import { redisService } from '../config/redis.ts';
import { AuthController } from '../controllers/auth.controller.ts';
import { PrismaUserRepository } from '../repository/user.repository.ts';
import { AuthService } from '../services/auth.service.ts';
import { AuthTokenService } from '../utils/auth.ts';
import { notificationProducer } from '../kafka/prducer/notification.producer.ts';
import { sendWelcomeEmail } from '../utils/email.ts';
import { OtpGenerator } from '../utils/otp.ts';
import { PasswordService } from '../utils/password.ts';

const authRouter = Router();
const authService = new AuthService({
  userRepository: new PrismaUserRepository(prisma),
  passwordService: new PasswordService(),
  otpGenerator: new OtpGenerator(),
  authTokenService: new AuthTokenService(),
  redis: redisService,
  sendOtpEmail: (email, otp, ttlMinutes) =>
    notificationProducer.sendOtpEmail(email, otp, ttlMinutes),
  sendWelcomeEmail,
});
const authController = new AuthController(authService);

authRouter.post('/auth/send-otp', authController.sendOtp);
authRouter.post('/auth/verify-otp', authController.verifyOtp);
authRouter.post('/auth/login', authController.login);
authRouter.post('/auth/google', authController.verifyGoogleIdToken);
authRouter.get('/auth/profile', authController.getProfile);
authRouter.post('/auth/rotate-refresh-token', authController.rotateRefreshToken);

export default authRouter;
