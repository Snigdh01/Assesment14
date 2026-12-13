import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { asyncHandler, ok } from '../lib/http.js';
import { authenticate } from '../middleware/auth.js';
import { login, logout, me, refresh, register } from '../services/authService.js';
import { permissionsFor } from '../types.js';
import { evaluateEntitlement } from '../services/subscriptionService.js';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email().max(160),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include a letter')
    .regex(/[0-9]/, 'Password must include a number'),
  displayName: z.string().min(2).max(80)
});

authRouter.post(
  '/register',
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const body = registerSchema.parse(req.body);
    const result = register(db, body);
    ok(res, { user: result.user, tokens: pickTokens(result) }, undefined, 201);
  })
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const body = z.object({ email: z.string().email(), password: z.string().min(1).max(128) }).parse(req.body);
    const result = login(db, body.email, body.password);
    ok(res, { user: result.user, tokens: pickTokens(result) });
  })
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const body = z.object({ refreshToken: z.string().min(10) }).parse(req.body);
    const result = refresh(db, body.refreshToken);
    ok(res, { user: result.user, tokens: pickTokens(result) });
  })
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const body = z.object({ refreshToken: z.string().optional() }).parse(req.body ?? {});
    ok(res, logout(db, body.refreshToken));
  })
);

authRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const user = me(db, req.user!.id);
    ok(res, {
      user,
      permissions: permissionsFor(req.user!.role),
      entitlement: evaluateEntitlement(db, req.user!.id)
    });
  })
);

function pickTokens(result: { accessToken: string; refreshToken: string; tokenType: string; expiresIn: number; refreshExpiresAt: string }) {
  return {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    tokenType: result.tokenType,
    expiresIn: result.expiresIn,
    refreshExpiresAt: result.refreshExpiresAt
  };
}
