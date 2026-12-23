import { Router } from 'express';
import { prisma } from '../config/prisma.ts';
import { redisService } from '../config/redis.ts';
import { UserController } from '../controllers/user.controller.ts';
import { requireAuth } from '../middleware/auth.middleware.ts';
import { PrismaUserRepository } from '../repository/user.repository.ts';
import { UserService } from '../services/user.service.ts';

const userRouter = Router();
const userService = new UserService({
  userRepository: new PrismaUserRepository(prisma),
  redis: redisService,
});
const userController = new UserController(userService);

// Protect all /users/* routes so only authenticated users can access them.
userRouter.use('/users', requireAuth);

userRouter.get('/users/profile', userController.getProfile);
userRouter.patch('/users/profile', userController.updateProfile);
userRouter.put('/users/profile', userController.updateProfile);
userRouter.delete('/users/profile', userController.deleteProfile);

export default userRouter;
