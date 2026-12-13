import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { asyncHandler, ok } from '../lib/http.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { createUpload, finalizeUpload, getAsset, verifyUploadSignature } from '../services/mediaService.js';
import { listJobs, processJob, retryJob, runDueJobs } from '../services/jobService.js';
import { errors } from '../lib/errors.js';

export const mediaRouter = Router();

const uploadInitSchema = z.object({
  titleId: z.string().min(1).max(64),
  fileName: z.string().min(1).max(200),
  mimeType: z.enum(['video/mp4', 'video/webm', 'video/quicktime', 'image/png', 'image/jpeg']),
  bytes: z.number().int().positive().max(25 * 1024 * 1024)
});

mediaRouter.post(
  '/media/uploads',
  authenticate,
  requireRole('media_ops', 'admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const body = uploadInitSchema.parse(req.body);
    ok(res, createUpload(db, req.user!.id, body), undefined, 201);
  })
);

/** Binary upload endpoint. Express parses it as a raw buffer only for this route. */
mediaRouter.put(
  '/media/uploads/:id/content',
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    verifyUploadSignature(String(req.params.id), req.query.expires as string | undefined, req.query.signature as string | undefined);
    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const checksum = req.headers['x-checksum-sha256'] as string | undefined;
    const result = finalizeUpload(db, 'upload-signature', String(req.params.id), buffer, { checksum });
    ok(res, result, undefined, result.idempotent ? 200 : 201);
  })
);

mediaRouter.get(
  '/media/assets/:id',
  authenticate,
  requireRole('media_ops', 'admin', 'content_editor'),
  asyncHandler(async (req, res) => {
    ok(res, getAsset(req.app.locals.db as Db, String(req.params.id)));
  })
);

mediaRouter.get(
  '/admin/jobs',
  authenticate,
  requireRole('media_ops', 'admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    ok(res, listJobs(db, { status, limit: Number(req.query.limit ?? 30) || 30 }));
  })
);

mediaRouter.post(
  '/admin/jobs/:id/retry',
  authenticate,
  requireRole('media_ops', 'admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    ok(res, retryJob(db, String(req.params.id), req.user!.id));
  })
);

/** Advances the queue synchronously so demo/CI environments do not need a Redis worker. */
mediaRouter.post(
  '/admin/jobs/run',
  authenticate,
  requireRole('media_ops', 'admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const limit = Math.min(20, Number(req.body?.limit ?? 10) || 10);
    const processed = await runDueJobs(db, limit);
    ok(res, { processed, jobs: listJobs(db, { limit: 20 }) });
  })
);

mediaRouter.post(
  '/admin/jobs/:id/process',
  authenticate,
  requireRole('media_ops', 'admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    ok(res, await processJob(db, String(req.params.id)));
  })
);
