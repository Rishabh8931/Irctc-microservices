import { Router } from 'express';
import authRouter from './auth.routes.ts';
import healthRouter from './health.routes.ts';
import userRouter from './user.routes.ts';

const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use(authRouter);
apiRouter.use(userRouter);

export default apiRouter;
