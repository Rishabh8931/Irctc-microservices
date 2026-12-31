import { Router } from 'express';
import { prisma } from '../config/prisma.ts';
import { redisService } from '../config/redis.ts';
import { StationController } from '../controllers/station.controller.ts';
import { adminProducer } from '../kafka/producer/admin.producer.ts';
import { PrismaStationRepository } from '../repositories/station.repository.ts';
import { StationService } from '../services/station.service.ts';

// Dependency injection wiring: Prisma repository -> StationService -> StationController.
const stationRouter = Router();
const stationService = new StationService({
  stationRepository: new PrismaStationRepository(prisma),
  redis: redisService,
  adminProducer,
});


const stationController = new StationController(stationService);

// Frontend `admin.api.js` aur gateway `/admins` prefix ke exact routes:
stationRouter.post('/stations/station', stationController.createStation);
stationRouter.get('/stations/station', stationController.getStations);
stationRouter.get('/stations/station/:id', stationController.getStationById);
stationRouter.patch('/stations/station/:id', stationController.updateStation);
stationRouter.put('/stations/station/:id', stationController.updateStation);
stationRouter.delete('/stations/station/:id', stationController.deleteStation);

export default stationRouter;

