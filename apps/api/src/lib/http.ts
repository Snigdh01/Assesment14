import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from './errors.js';
import { logger } from './logger.js';

export type ApiResponse<T> = { data: T; meta?: Record<string, unknown> };

export function ok<T>(res: Response, data: T, meta?: Record<string, unknown>, status = 200): void {
  res.status(status).json({ data, ...(meta ? { meta } : {}) });
}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function pagination(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit ?? 12) || 12));
  return { page, limit, offset: (page - 1) * limit };
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' }, requestId: res.locals.requestId });
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  const requestId = res.locals.requestId as string;
  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
      },
      requestId
    });
    return;
  }
  if (error instanceof AppError) {
    if (error.status >= 500) logger.error(error.message, { requestId, code: error.code });
    res.status(error.status).json({
      error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) },
      requestId
    });
    return;
  }
  const maybe = error as { type?: string; status?: number; message?: string };
  if (maybe?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Upload exceeds the allowed size' }, requestId });
    return;
  }
  if (maybe?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Malformed JSON body' }, requestId });
    return;
  }
  logger.error('Unhandled request error', {
    requestId,
    path: req.path,
    method: req.method,
    error: maybe?.message ?? String(error)
  });
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' }, requestId });
}
