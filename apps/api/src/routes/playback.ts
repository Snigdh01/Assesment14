import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { asyncHandler, ok } from '../lib/http.js';
import { authenticate } from '../middleware/auth.js';
import {
  authorizeStream,
  endSession,
  heartbeat,
  issuePlaybackToken,
  listSessions,
  manifest,
  startSession
} from '../services/playbackService.js';
import { getProgress, listHistory, upsertProgress } from '../services/progressService.js';
import { config } from '../config.js';
import { errors } from '../lib/errors.js';

export const playbackRouter = Router();

const startSchema = z.object({
  titleId: z.string().min(1).max(64),
  episodeId: z.string().max(64).optional().nullable(),
  deviceName: z.string().max(80).optional(),
  fingerprint: z.string().max(120).optional()
});

playbackRouter.post(
  '/sessions',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const body = startSchema.parse(req.body);
    const result = startSession(db, req.user!.id, {
      ...body,
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });
    ok(res, result, undefined, 201);
  })
);

playbackRouter.get(
  '/sessions',
  authenticate,
  asyncHandler(async (req, res) => {
    ok(res, listSessions(req.app.locals.db as Db, req.user!.id));
  })
);

playbackRouter.post(
  '/sessions/:id/heartbeat',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    ok(res, heartbeat(db, req.user!.id, String(req.params.id)));
  })
);

playbackRouter.post(
  '/sessions/:id/end',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    ok(res, endSession(db, req.user!.id, String(req.params.id)));
  })
);

playbackRouter.post(
  '/sessions/:id/token',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const result = issuePlaybackToken(db, req.user!.id, String(req.params.id));
    res.setHeader('cache-control', 'no-store');
    ok(res, result);
  })
);

/** Sandbox CDN edge: verifies the short-lived signed URL on every request. */
playbackRouter.get(
  '/stream',
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const token = String(req.query.token ?? '');
    if (!token) throw errors.forbidden('Missing playback token', 'TOKEN_MISSING');
    const { session, title } = authorizeStream(db, token);
    res.setHeader('content-type', 'application/vnd.apple.mpegurl');
    res.setHeader('cache-control', 'private, max-age=30');
    res.setHeader('x-streamsphere-title', title.name);
    res.setHeader('x-streamsphere-session', session.id);
    res.send(manifest(session.id, { signature: token, ttl: config.playbackUrlTtlSeconds }));
  })
);

const progressSchema = z.object({
  titleId: z.string().min(1).max(64),
  episodeId: z.string().max(64).nullable().optional(),
  positionSeconds: z.number().min(0).max(86400),
  durationSeconds: z.number().positive().max(86400),
  eventId: z.string().max(64).optional()
});

playbackRouter.post(
  '/progress',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const body = progressSchema.parse(req.body);
    ok(res, upsertProgress(db, req.user!.id, body));
  })
);

playbackRouter.get(
  '/progress/:titleId',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    ok(res, getProgress(db, req.user!.id, String(req.params.titleId).slice(0, 64)));
  })
);

playbackRouter.get(
  '/history',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    ok(res, listHistory(db, req.user!.id));
  })
);
