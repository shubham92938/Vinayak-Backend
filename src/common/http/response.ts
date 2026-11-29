import { Response } from 'express';
import { ErrorCode, ErrorCodeValue } from './errors.js';

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
  requestId?: string;
}

export interface ApiError {
  success: false;
  error: {
    code: ErrorCodeValue;
    message: string;
    details?: unknown[];
  };
  requestId?: string;
}

export function ok<T>(res: Response, data: T, status = 200, meta?: PaginationMeta): void {
  const body: ApiSuccess<T> = {
    success: true,
    data,
    ...(meta ? { meta } : {}),
  };
  res.status(status).json(body);
}

export function created<T>(res: Response, data: T): void {
  ok(res, data, 201);
}

export function noContent(res: Response): void {
  res.status(204).end();
}

export function fail(
  res: Response,
  code: ErrorCodeValue,
  message: string,
  status: number,
  details?: unknown[],
): void {
  const body: ApiError = {
    success: false,
    error: { code, message, ...(details ? { details } : {}) },
  };
  res.status(status).json(body);
}
