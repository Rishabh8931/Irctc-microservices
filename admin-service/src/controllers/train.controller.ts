import type {RequestHandler} from 'express';
import type {TrainService} from '../services/train.service.ts';
import {ApiResponse, asyncHandler} from '../utils/asyncHandler.ts';
import {parsePagination} from '../utils/pagination.ts';

