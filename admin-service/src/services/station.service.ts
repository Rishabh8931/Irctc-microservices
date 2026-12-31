import type { StationEvent } from '../../../shared/dist/events/admin.events.js';
import type { PaginationMetadata } from '../../../shared/dist/http/api-response.js';
import logger from '../config/logger.ts';
import type { AdminProducer } from '../kafka/producer/admin.producer.ts';
import type { StationRepository } from '../repositories/station.repository.ts';
import type {
  CreateStationInput,
  StationDTO,
  StationQueryParams,
  UpdateStationInput,
} from '../types/admin.ts';
import {
  ADMIN_CACHE_KEYS,
  type AdminCacheRedis,
  getCachedJson,
  invalidateCacheKeys,
  setCachedJson,
} from '../utils/cache.ts';
import { ConflictError, NotFoundError } from '../utils/errors.ts';
import { buildPaginationMeta } from '../utils/pagination.ts';

export interface StationServiceDependencies {
  stationRepository: Pick<
    StationRepository,
    'create' | 'findById' | 'findMany' | 'update' | 'deleteById'
  >;
  redis: AdminCacheRedis;
  adminProducer: Pick<
    AdminProducer,
    'publishStationCreated' | 'publishStationUpdated'
  >;
}

// Prisma Station model ko shared Kafka StationEvent payload me convert karta hai.
function toStationEvent(station: StationDTO): StationEvent {
  return {
    id: station.id,
    name: station.name,
    code: station.code,
    city: station.city,
    state: station.state,
    updatedAt: station.updatedAt.toISOString(),
  };
}

// Business logic layer for stations: DB persistence, Redis caching, pagination meta, aur Kafka events coordinate karta hai.
export class StationService {
  private readonly stationRepository: StationServiceDependencies['stationRepository'];
  private readonly redis: StationServiceDependencies['redis'];
  private readonly adminProducer: StationServiceDependencies['adminProducer'];

  constructor(dependencies: StationServiceDependencies) {
    this.stationRepository = dependencies.stationRepository;
    this.redis = dependencies.redis;
    this.adminProducer = dependencies.adminProducer;
  }

  // Station create karke Redis me cache karta hai aur downstream search/inventory sync ke liye Kafka event emit karta hai.
  async createStation(data: CreateStationInput): Promise<StationDTO> {
    const normalizedData: CreateStationInput = {
      ...data,
      code: data.code.trim().toUpperCase(),
    };

    const existing = await this.stationRepository.findMany({
      search: normalizedData.code,
      page: 1,
      limit: 1,
      skip: 0,
    });

    if (existing.items.length > 0) {
      throw new ConflictError('Station with this code already exists');
    }

    const station = await this.stationRepository.create(normalizedData);
    logger.info(`Station created with ID: ${station.id}`, { stationId: station.id, code: station.code });
    await setCachedJson(this.redis, ADMIN_CACHE_KEYS.stationById(station.id), station);

    await this.publishEventSafely('created', station);

    return station;
  }

  // Paginated list aur metadata return karta hai.
  async getStations(
    params: StationQueryParams,
  ): Promise<{ items: StationDTO[]; pagination: PaginationMetadata }> {
    const { items, totalItems } = await this.stationRepository.findMany(params);
    return {
      items,
      pagination: buildPaginationMeta(params.page, params.limit, totalItems),
    };
  }

  // Pehle Redis cache check karta hai; miss hone par DB se fetch karke cache backfill karta hai.
  async getStationById(id: string): Promise<StationDTO> {
    const cacheKey = ADMIN_CACHE_KEYS.stationById(id);
    const cached = await getCachedJson<StationDTO>(this.redis, cacheKey);
    if (cached) {
      logger.debug('Station cache hit', { stationId: id });
      return {
        ...cached,
        createdAt: new Date(cached.createdAt),
        updatedAt: new Date(cached.updatedAt),
      };
    }

    logger.debug('Station cache miss; querying DB', { stationId: id });
    const station = await this.stationRepository.findById(id);
    if (!station) {
      throw new NotFoundError('Station not found', 'STATION_NOT_FOUND');
    }

    await setCachedJson(this.redis, cacheKey, station);
    return station;
  }

  // Station update karta hai, Redis cache refresh karta hai, aur update event emit karta hai.
  async updateStation(id: string, data: UpdateStationInput): Promise<StationDTO> {
    const normalizedData: UpdateStationInput = {
      ...data,
      ...(data.code !== undefined ? { code: data.code.trim().toUpperCase() } : {}),
    };
    const updated = await this.stationRepository.update(id, normalizedData);
    if (!updated) {
      throw new NotFoundError('Station not found', 'STATION_NOT_FOUND');
    }

    await setCachedJson(this.redis, ADMIN_CACHE_KEYS.stationById(id), updated);
    logger.info('Station updated', { stationId: updated.id, code: updated.code });
    await this.publishEventSafely('updated', updated);
    return updated;
  }

  // Station delete karke Redis cache entry invalidate karta hai.
  async deleteStation(id: string): Promise<void> {
    const deleted = await this.stationRepository.deleteById(id);
    if (!deleted) {
      throw new NotFoundError('Station not found', 'STATION_NOT_FOUND');
    }

    await invalidateCacheKeys(this.redis, [ADMIN_CACHE_KEYS.stationById(id)]);
    logger.info('Station deleted', { stationId: id });
  }

  // Best-effort Kafka publish: agar local dev me Kafka broker down ho toh DB operation roll back/fail nahi hota.
  private async publishEventSafely(
    action: 'created' | 'updated',
    station: StationDTO,
  ): Promise<void> {
    try { 
      const payload = toStationEvent(station);
      if (action === 'created') {
        await this.adminProducer.publishStationCreated(payload);
      } else {
        await this.adminProducer.publishStationUpdated(payload);
      }
    } catch (error) {
      logger.error(`Failed to publish station.${action} event to Kafka`, {
        stationId: station.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

