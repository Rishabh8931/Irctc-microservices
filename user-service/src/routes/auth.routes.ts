import { Router } from 'express';
import { prisma } from '../config/prisma.ts';
import { AuthController } from '../controllers/auth.controller.ts';
import { PrismaUserRepository } from '../repository/user.repository.ts';
import { AuthService } from '../services/auth.service.ts';
import { sendOtpEmail, sendWelcomeEmail } from '../utils/email.ts';
import { OtpGenerator } from '../utils/otp.ts';
import { PasswordService } from '../utils/password.ts';

const authRouter = Router();
const authService = new AuthService({
  userRepository: new PrismaUserRepository(prisma),
  passwordService: new PasswordService(),
  otpGenerator: new OtpGenerator(),
  sendOtpEmail,
  sendWelcomeEmail,
});
const authController = new AuthController(authService);

authRouter.post('/auth/send-otp', authController.sendOtp);
authRouter.post('/auth/verify-otp', authController.verifyOtp);

export default authRouter;
