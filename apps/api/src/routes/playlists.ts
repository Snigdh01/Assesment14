import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { asyncHandler, ok } from '../lib/http.js';
import { authenticate } from '../middleware/auth.js';
import { addItem, createPlaylist, deletePlaylist, getPlaylist, listPlaylists, removeItem, updatePlaylist } from '../services/playlistService.js';

export const playlistRouter = Router();
playlistRouter.use(authenticate);

playlistRouter.get(
  '/',
  asyncHandler(async (req, res) => ok(res, listPlaylists(req.app.locals.db as Db, req.user!.id)))
);

playlistRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = z
      .object({ name: z.string().trim().min(1).max(80), description: z.string().max(300).optional(), isPublic: z.boolean().optional() })
      .parse(req.body);
    ok(res, createPlaylist(req.app.locals.db as Db, req.user!.id, body), undefined, 201);
  })
);

playlistRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    ok(res, getPlaylist(req.app.locals.db as Db, req.user!.id, String(req.params.id)));
  })
);

playlistRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const body = z
      .object({ name: z.string().trim().min(1).max(80).optional(), description: z.string().max(300).optional(), isPublic: z.boolean().optional() })
      .parse(req.body);
    ok(res, updatePlaylist(req.app.locals.db as Db, req.user!.id, String(req.params.id), body));
  })
);

playlistRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    deletePlaylist(req.app.locals.db as Db, req.user!.id, String(req.params.id));
    ok(res, { deleted: true });
  })
);

playlistRouter.post(
  '/:id/items',
  asyncHandler(async (req, res) => {
    const body = z.object({ titleId: z.string().min(1).max(64) }).parse(req.body);
    ok(res, addItem(req.app.locals.db as Db, req.user!.id, String(req.params.id), body.titleId), undefined, 201);
  })
);

playlistRouter.delete(
  '/:id/items/:titleId',
  asyncHandler(async (req, res) => {
    ok(res, removeItem(req.app.locals.db as Db, req.user!.id, String(req.params.id), String(req.params.titleId)));
  })
);
