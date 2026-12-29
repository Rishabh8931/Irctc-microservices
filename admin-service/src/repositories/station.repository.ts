import type { PrismaClient, Station } from '../generated/prisma/client.ts';
import type {
  CreateStationInput,
  StationQueryParams,
  UpdateStationInput,
} from '../types/admin.ts';
import { ConflictError } from '../utils/errors.ts';

export interface StationRepository {
  create(data: CreateStationInput): Promise<Station>;
  findById(id: string): Promise<Station | null>;
  findMany(params: StationQueryParams): Promise<{ items: Station[]; totalItems: number }>;
  update(id: string, data: UpdateStationInput): Promise<Station | null>;
  deleteById(id: string): Promise<boolean>;
}

// Station code ko hamesha trimmed uppercase me normalize karta hai taaki DB me mixed-case duplicates na banein.
function normalizeStationCode(code: string): string {
  return code.trim().toUpperCase();
}

// Helper jo Prisma error codes (jaise P2002 unique violation, P2025 record not found) safely inspect karta hai.
function hasPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  );
}

// Database layer: sirf Prisma ke through `admin.stations` table se baat karta hai (no HTTP ya business rules).
export class PrismaStationRepository implements StationRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  // Naya station insert karta hai; agar same name ya code pehle se ho toh 409 ConflictError throw karta hai.
  async create(data: CreateStationInput): Promise<Station> {
    try {
      return await this.prisma.station.create({
        data: {
          ...data,
          code: normalizeStationCode(data.code),
        },
      });
    } catch (error) {
      if (hasPrismaErrorCode(error, 'P2002')) {
        throw new ConflictError(
          'Station with this name or code already exists',
          'STATION_ALREADY_EXISTS',
          { cause: error },
        );
      }
      throw error;
    }
  }

  findById(id: string): Promise<Station | null> {
    return this.prisma.station.findUnique({ where: { id } });
  }

  // Paginated station list fetch karta hai aur optional search term par name/code/city/state filter lagata hai.
  async findMany(
    params: StationQueryParams,
  ): Promise<{ items: Station[]; totalItems: number }> {
    const trimmedSearch = params.search?.trim();
    const where = trimmedSearch
      ? {
          OR: [
            { name: { contains: trimmedSearch, mode: 'insensitive' as const } },
            { code: { contains: trimmedSearch, mode: 'insensitive' as const } },
            { city: { contains: trimmedSearch, mode: 'insensitive' as const } },
            { state: { contains: trimmedSearch, mode: 'insensitive' as const } },
          ],
        }
      : undefined;

    const [items, totalItems] = await Promise.all([
      this.prisma.station.findMany({
        ...(where ? { where } : {}),
        orderBy: { name: 'asc' },
        skip: params.skip,
        take: params.limit,
      }),
      this.prisma.station.count(where ? { where } : undefined),
    ]);

    return { items, totalItems };
  }

  // Existing station update karta hai; missing hone par null aur duplicate name/code par 409 deta hai.
  async update(id: string, data: UpdateStationInput): Promise<Station | null> {
    try {
      return await this.prisma.station.update({
        where: { id },
        data: {
          ...data,
          ...(data.code !== undefined ? { code: normalizeStationCode(data.code) } : {}),
        },
      });
    } catch (error) {
      if (hasPrismaErrorCode(error, 'P2025')) {
        return null;
      }
      if (hasPrismaErrorCode(error, 'P2002')) {
        throw new ConflictError(
          'Station with this name or code already exists',
          'STATION_ALREADY_EXISTS',
          { cause: error },
        );
      }
      throw error;
    }
  }

  // Station delete karta hai; record na milne par false return karta hai taaki service 404 de sake.
  async deleteById(id: string): Promise<boolean> {
    try {
      await this.prisma.station.delete({ where: { id } });
      return true;
    } catch (error) {
      if (hasPrismaErrorCode(error, 'P2025')) {
        return false;
      }
      throw error;
    }
  }
}

