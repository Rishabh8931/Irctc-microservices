import type { ScheduleStatus, SeatType } from '../generated/prisma/client.ts';

// Pagination query & response shapes for list endpoints (e.g. GET /admins/stations/station).
export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
}

export interface StationQueryParams extends PaginationParams {
  search?: string;
}

export interface ScheduleQueryParams {
  trainId?: string;
  departureDate?: Date;
  status?: ScheduleStatus;
}

// Station DTO & write payloads.
export interface StationDTO {
  id: string;
  name: string;
  code: string;
  city: string;
  state: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateStationInput {
  name: string;
  code: string;
  city: string;
  state?: string;
}

export interface UpdateStationInput {
  name?: string;
  code?: string;
  city?: string;
  state?: string | null;
}

// Train & Seat DTOs matching frontend TrainManager + Prisma schema.
export interface SeatInput {
  seatNumber: number;
  seatType: SeatType;
  price: number;
  isActive?: boolean;
}

export interface SeatDTO {
  id: string;
  seatNumber: number;
  seatType: SeatType;
  isActive: boolean;
  price: string;
  trainId: string;
}

export interface TrainDTO {
  id: string;
  trainName: string;
  trainNumber: string;
  coachName: string;
  totalSeats: number;
  createdAt: Date;
  updatedAt: Date;
  seats?: SeatDTO[];
}

export interface CreateTrainInput {
  trainName: string;
  trainNumber: string;
  coachName: string;
  seats: SeatInput[];
}

export interface UpdateTrainInput {
  trainName?: string;
  coachName?: string;
}

// Route & stop DTOs matching frontend RouteManager + Prisma schema.
export interface RouteStopInput {
  stationId: string;
  sequenceNumber: number;
  arrivalTime: string | null;
  departureTime: string | null;
  dayOffset?: number;
  distanceFromOrigin?: number;
}

export interface CreateRouteInput {
  trainId: string;
  stations: RouteStopInput[];
}

// Schedule DTOs matching frontend ScheduleManager + Prisma schema.
export interface CreateScheduleInput {
  trainId: string;
  departureDate: Date;
  status?: ScheduleStatus;
}

