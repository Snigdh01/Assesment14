import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { asyncHandler, ok, pagination } from '../lib/http.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { archiveTitle, createEpisode, createTitle, listTitles, publishTitle, updateTitle } from '../services/catalogService.js';
import { overview, synthesiseWatchHistory } from '../services/analyticsService.js';
import { listJobs } from '../services/jobService.js';

export const adminRouter = Router();
adminRouter.use(authenticate);

const titleSchema = z.object({
  name: z.string().trim().min(1).max(160),
  slug: z.string().max(80).optional(),
  synopsis: z.string().max(2000).optional(),
  kind: z.enum(['movie', 'series']),
  releaseYear: z.number().int().min(1900).max(2100),
  maturityRating: z.enum(['G', 'PG', 'PG-13', 'R', 'TV-MA']).optional(),
  runtimeSeconds: z.number().int().min(60).max(43200).nullable().optional(),
  accessTier: z.enum(['free', 'premium']).optional(),
  genres: z.array(z.string().max(50)).max(5).optional(),
  studio: z.string().max(120).optional()
});

adminRouter.get(
  '/titles',
  requireRole('content_editor', 'admin', 'media_ops'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const { page, limit } = pagination(req.query as Record<string, unknown>);
    const query = req.query as Record<string, string | undefined>;
    const result = listTitles(db, { q: query.q, genre: query.genre, kind: query.kind, sort: query.sort as never, page, limit }, { includeUnpublished: true });
    ok(res, result.items, { total: result.total, page: result.page, pages: result.pages });
  })
);

adminRouter.post(
  '/titles',
  requireRole('content_editor', 'admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const body = titleSchema.parse(req.body);
    const id = createTitle(db, req.user!.id, body);
    ok(res, { id }, undefined, 201);
  })
);

adminRouter.patch(
  '/titles/:id',
  requireRole('content_editor', 'admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const body = titleSchema.partial().parse(req.body);
    const row = updateTitle(db, req.user!.id, String(req.params.id), body as Record<string, unknown>);
    ok(res, {
      id: row.id,
      name: row.name,
      slug: row.slug
    });
  })
);

adminRouter.post(
  '/titles/:id/publish',
  requireRole('content_editor', 'admin'),
  asyncHandler(async (req, res) => {
    ok(res, publishTitle(req.app.locals.db as Db, req.user!.id, String(req.params.id)));
  })
);

adminRouter.post(
  '/titles/:id/archive',
  requireRole('content_editor', 'admin'),
  asyncHandler(async (req, res) => {
    archiveTitle(req.app.locals.db as Db, req.user!.id, String(req.params.id));
    ok(res, { archived: true });
  })
);

adminRouter.post(
  '/titles/:id/episodes',
  requireRole('content_editor', 'admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const body = z
      .object({
        season: z.number().int().min(1).max(50),
        episodeNumber: z.number().int().min(1).max(500),
        name: z.string().min(1).max(160),
        synopsis: z.string().max(1000).optional(),
        durationSeconds: z.number().int().min(30).max(20000)
      })
      .parse(req.body);
    ok(res, createEpisode(db, req.user!.id, String(req.params.id), body), undefined, 201);
  })
);

adminRouter.get(
  '/audit',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const limit = Math.min(100, Number(req.query.limit ?? 50) || 50);
    const rows = db
      .prepare(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.metadata, a.created_at, u.email AS actor_email
         FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT ?`
      )
      .all(limit) as Array<Record<string, unknown>>;
    ok(res, rows.map((r) => ({ ...r, metadata: safeParse(r.metadata as string) })));
  })
);

adminRouter.get(
  '/analytics/overview',
  requireRole('admin', 'content_editor'),
  asyncHandler(async (req, res) => {
    const days = Math.min(365, Number(req.query.days ?? 30) || 30);
    ok(res, overview(req.app.locals.db as Db, days));
  })
);

adminRouter.get(
  '/analytics/jobs',
  requireRole('admin', 'media_ops'),
  asyncHandler(async (req, res) => ok(res, listJobs(req.app.locals.db as Db, { limit: 50 })))
);

adminRouter.post(
  '/analytics/synthetic-history',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const target = z.object({ userId: z.string().optional(), count: z.number().int().min(1).max(200).optional() }).parse(req.body ?? {});
    ok(res, synthesiseWatchHistory(db, target.userId ?? req.user!.id, target.count ?? 25), undefined, 201);
  })
);

adminRouter.get(
  '/users',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const rows = db.prepare('SELECT id, email, display_name, role, created_at FROM users ORDER BY created_at LIMIT 100').all();
    ok(res, rows);
  })
);

function safeParse(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}
