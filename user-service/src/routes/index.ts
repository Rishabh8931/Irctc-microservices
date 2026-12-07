import { Router } from 'express';
import healthRouter from './health.routes.ts';

const apiRouter = Router();

apiRouter.use(healthRouter);

export default apiRouter;
