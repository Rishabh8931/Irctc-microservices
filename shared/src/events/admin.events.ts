// Shared Kafka event contracts for admin-service -> search-service / inventory-service sync.

export interface StationEvent {
  id: string;
  name: string;
  code: string;
  city: string;
  state: string | null;
  updatedAt: string;
}

export interface TrainSeatEvent {
  id: string;
  seatNumber: number;
  seatType: 'LOWER' | 'MIDDLE' | 'UPPER' | 'SIDE_LOWER' | 'SIDE_UPPER';
  isActive: boolean;
  price: string;
}

export interface TrainEvent {
  id: string;
  trainName: string;
  trainNumber: string;
  coachName: string;
  totalSeats: number;
  seats?: readonly TrainSeatEvent[];
  updatedAt: string;
}

export interface RouteStopEvent {
  stationId: string;
  stationCode?: string;
  stationName?: string;
  city?: string;
  arrivalTime: string | null;
  departureTime: string | null;
  dayOffset: number;
  sequenceNumber: number;
  distanceFromOrigin: number;
}

export interface RouteEvent {
  id: string;
  trainId: string;
  stops: readonly RouteStopEvent[];
  updatedAt: string;
}

export interface ScheduleEvent {
  id: string;
  trainId: string;
  departureDate: string;
  status: 'ACTIVE' | 'CANCELLED' | 'DELAYED';
  updatedAt: string;
}

