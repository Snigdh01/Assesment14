import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { asyncHandler, ok, pagination } from '../lib/http.js';
import { optionalAuth } from '../middleware/auth.js';
import { getTitleBySlug, homeRails, listGenres, listTitles } from '../services/catalogService.js';
import { recordEvent, recommendations } from '../services/analyticsService.js';
import { evaluateEntitlement } from '../services/subscriptionService.js';
import { authenticate } from '../middleware/auth.js';
import { errors } from '../lib/errors.js';

export const catalogRouter = Router();

catalogRouter.get(
  '/titles',
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const { page, limit } = pagination(req.query as Record<string, unknown>);
    const query = z
      .object({
        q: z.string().trim().max(100).optional(),
        genre: z.string().max(50).optional(),
        kind: z.enum(['movie', 'series', 'documentary', 'animation']).optional(),
        sort: z.enum(['newest', 'name', 'views']).optional()
      })
      .parse(req.query);
    const result = listTitles(db, { ...query, page, limit } as never);
    ok(res, result.items, { page: result.page, limit: result.limit, total: result.total, pages: result.pages });
    if (query.q) recordEvent(db, req.user?.id ?? null, { type: 'search_performed', metadata: { q: query.q, results: result.total } });
  })
);

catalogRouter.get(
  '/titles/:slug',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const title = getTitleBySlug(db, String(req.params.slug).slice(0, 100));
    const entitlement = req.user ? evaluateEntitlement(db, req.user.id) : null;
    ok(res, { ...title, playable: title.accessTier === 'free' || Boolean(entitlement?.active), entitlement });
    if (req.user) recordEvent(db, req.user.id, { type: 'title_viewed', titleId: title.id });
  })
);

catalogRouter.get(
  '/genres',
  asyncHandler(async (req, res) => {
    ok(res, listGenres(req.app.locals.db as Db));
  })
);

catalogRouter.get(
  '/home',
  optionalAuth,
  asyncHandler(async (req, res) => {
    ok(res, homeRails(req.app.locals.db as Db, req.user?.id ?? null));
  })
);

catalogRouter.get(
  '/recommendations',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const limit = Math.min(20, Math.max(1, Number(req.query.limit ?? 8) || 8));
    const result = await recommendations(db, req.user!.id, limit);
    ok(res, result.items, { strategy: result.strategy, fallback: result.fallback });
  })
);

catalogRouter.get(
  '/search',
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) throw errors.badRequest('Search query must be at least 2 characters');
    const { page, limit } = pagination(req.query as Record<string, unknown>);
    const result = listTitles(db, { q, page, limit });
    ok(res, result.items, { total: result.total, page: result.page, pages: result.pages });
  })
);
