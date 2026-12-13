import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import type { Db } from './db/index.js';
import { config } from './config.js';
import { errorHandler, notFoundHandler } from './lib/http.js';
import { uuid } from './lib/ids.js';
import { logger } from './lib/logger.js';
import { increment } from './lib/metrics.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { playbackRouter } from './routes/playback.js';
import { playlistRouter } from './routes/playlists.js';
import { subscriptionRouter } from './routes/subscriptions.js';
import { mediaRouter } from './routes/media.js';
import { adminRouter } from './routes/admin.js';
import { opsRouter } from './routes/ops.js';

export function createApp(db: Db): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.locals.db = db;

  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));
  app.use(cors({ origin: config.corsOrigin.split(',').map((o) => o.trim()), credentials: true }));

  // Raw binary body for the signed upload endpoint must be registered before JSON.
  app.put('/api/v1/media/uploads/:id/content', express.raw({ type: '*/*', limit: config.maxUploadBytes }));

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody: string }).rawBody = buf.toString('utf8');
      }
    })
  );

  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = String(req.headers['x-request-id'] ?? uuid()).slice(0, 64);
    res.locals.requestId = requestId;
    res.setHeader('x-request-id', requestId);
    const started = Date.now();
    res.on('finish', () => {
      increment('http_requests_total', { method: req.method, status: String(res.statusCode) });
      logger.info('request', {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - started,
        userId: req.user?.id
      });
    });
    next();
  });

  app.use(simpleRateLimit());

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/catalog', catalogRouter);
  app.use('/api/v1/playback', playbackRouter);
  app.use('/api/v1/playlists', playlistRouter);
  app.use('/api/v1', subscriptionRouter);
  app.use('/api/v1', mediaRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1', opsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

/** In-process sliding-window limiter for auth/webhook abuse. Redis-backed in production. */
function simpleRateLimit() {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const sensitive = /\/auth\/(login|register|refresh)|\/webhooks\//.test(req.path);
    if (!sensitive) return next();
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      buckets.set(key, { count: 1, resetAt: now + 60000 });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > 60) {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests; retry shortly' }, requestId: res.locals.requestId });
      return;
    }
    next();
  };
}
