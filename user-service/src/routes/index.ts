import { Router } from 'express';
import authRouter from './auth.routes.ts';
import healthRouter from './health.routes.ts';

const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use(authRouter);

export default apiRouter;
