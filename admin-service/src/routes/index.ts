import { Router } from 'express';
import stationRouter from './station.routes.ts';

// Central router for admin-service: mounts station and upcoming train/route/schedule routers.
const apiRouter = Router();

apiRouter.use(stationRouter);

export default apiRouter;
