import type { RequestHandler } from 'express';
import type { StationService } from '../services/station.service.ts';
import { ApiResponse, asyncHandler } from '../utils/asyncHandler.ts';
import { parsePagination } from '../utils/pagination.ts';
import {
  parseOrThrowBadRequest,
  uuidParamSchema,
} from '../utils/validations/admin.validation.ts';
import {
  createStationSchema,
  stationQuerySchema,
  updateStationSchema,
} from '../utils/validations/station.validation.ts';

// HTTP layer for station endpoints: request validate karke StationService call karta hai aur standardized JSON bhejta hai.
export class StationController {
  private readonly stationService: Pick<
    StationService,
    'createStation' | 'getStations' | 'getStationById' | 'updateStation' | 'deleteStation'
  >;

  constructor(
    stationService: Pick<
      StationService,
      'createStation' | 'getStations' | 'getStationById' | 'updateStation' | 'deleteStation'
    >,
  ) {
    this.stationService = stationService;
  }

  // POST /admins/stations/station — naya station create karta hai.
  readonly createStation: RequestHandler = asyncHandler(async (req, res) => {
    const payload = parseOrThrowBadRequest(createStationSchema, req.body);
    
    const station = await this.stationService.createStation(payload);
   

    res.status(201).json(
      ApiResponse.created(station, { message: 'Station created successfully' }),
    );
  });

  // GET /admins/stations/station?page=1&limit=20&search=... — paginated station list bhejta hai.
  // Top-level `data` (array) + `pagination` shape frontend StationManager & RouteManager ke expectations ke sath match karta hai.
  readonly getStations: RequestHandler = asyncHandler(async (req, res) => {
    const query = parseOrThrowBadRequest(stationQuerySchema, req.query);
    const paginationParams = parsePagination(query.page, query.limit);

    const result = await this.stationService.getStations({
      ...paginationParams,
      ...(query.search ? { search: query.search } : {}),
    });

    res.status(200).json({
      ...ApiResponse.ok(result.items, { message: 'Stations fetched successfully' }),
      pagination: result.pagination,
    });
  });

  // GET /admins/stations/station/:id — ek specific station UUID ke basis par fetch karta hai.
  readonly getStationById: RequestHandler = asyncHandler(async (req, res) => {
    const { id } = parseOrThrowBadRequest(uuidParamSchema, req.params);
    const station = await this.stationService.getStationById(id);

    res.status(200).json(
      ApiResponse.ok(station, { message: 'Station retrieved successfully' }),
    );
  });

  // PATCH/PUT /admins/stations/station/:id — station details update karta hai.
  readonly updateStation: RequestHandler = asyncHandler(async (req, res) => {
    const { id } = parseOrThrowBadRequest(uuidParamSchema, req.params);
    const payload = parseOrThrowBadRequest(updateStationSchema, req.body);
    const station = await this.stationService.updateStation(id, payload);

    res.status(200).json(
      ApiResponse.ok(station, { message: 'Station updated successfully' }),
    );
  });

  // DELETE /admins/stations/station/:id — station delete karta hai.
  readonly deleteStation: RequestHandler = asyncHandler(async (req, res) => {
    const { id } = parseOrThrowBadRequest(uuidParamSchema, req.params);
    await this.stationService.deleteStation(id);

    res.status(200).json(
      ApiResponse.ok(null, { message: 'Station deleted successfully' }),
    );
  });
}
