import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { asyncHandler, ok } from '../lib/http.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  cancelSubscription,
  createCheckout,
  evaluateEntitlement,
  handlePaymentEvent,
  listPlans,
  resumeSubscription,
  verifyWebhookSignature
} from '../services/subscriptionService.js';
import { errors } from '../lib/errors.js';
import { config } from '../config.js';
import { token } from '../lib/ids.js';

export const subscriptionRouter = Router();

subscriptionRouter.get(
  '/plans',
  asyncHandler(async (req, res) => ok(res, listPlans(req.app.locals.db as Db)))
);

subscriptionRouter.get(
  '/subscriptions/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const sub = db
      .prepare(
        `SELECT s.id, s.status, s.current_period_start, s.current_period_end, s.cancel_at_period_end, p.code AS plan_code, p.name AS plan_name
         FROM subscriptions s JOIN plans p ON p.id = s.plan_id
         WHERE s.user_id = ? ORDER BY s.created_at DESC LIMIT 1`
      )
      .get(req.user!.id) as Record<string, unknown> | undefined;
    ok(res, {
      entitlement: evaluateEntitlement(db, req.user!.id),
      subscription: sub
        ? {
            id: sub.id,
            status: sub.status,
            planCode: sub.plan_code,
            planName: sub.plan_name,
            currentPeriodStart: sub.current_period_start,
            currentPeriodEnd: sub.current_period_end,
            cancelAtPeriodEnd: Number(sub.cancel_at_period_end) === 1
          }
        : null
    });
  })
);

subscriptionRouter.post(
  '/subscriptions/checkout',
  authenticate,
  asyncHandler(async (req, res) => {
    const body = z.object({ planCode: z.string().min(2).max(32) }).parse(req.body);
    ok(res, createCheckout(req.app.locals.db as Db, req.user!.id, body.planCode), undefined, 201);
  })
);

/**
 * Sandbox-only helper so the demo UI can complete a checkout without a payment
 * provider. Disabled in production; the real path is the signed webhook below.
 */
subscriptionRouter.post(
  '/subscriptions/checkout/complete',
  authenticate,
  asyncHandler(async (req, res) => {
    if (config.env === 'production') throw errors.notFound('Route not found');
    const db = req.app.locals.db as Db;
    const body = z.object({ planCode: z.string().min(2).max(32) }).parse(req.body);
    const result = handlePaymentEvent(db, {
      id: `evt_sim_${token(10)}`,
      type: 'checkout.completed',
      data: { userId: req.user!.id, planCode: body.planCode, providerRef: `sim_${token(8)}` }
    });
    ok(res, { simulated: true, ...result, entitlement: evaluateEntitlement(db, req.user!.id) });
  })
);

subscriptionRouter.post(
  '/subscriptions/me/cancel',
  authenticate,
  asyncHandler(async (req, res) => {
    const body = z.object({ immediate: z.boolean().optional() }).parse(req.body ?? {});
    ok(res, cancelSubscription(req.app.locals.db as Db, req.user!.id, body.immediate ?? false));
  })
);

subscriptionRouter.post(
  '/subscriptions/me/resume',
  authenticate,
  asyncHandler(async (req, res) => {
    ok(res, resumeSubscription(req.app.locals.db as Db, req.user!.id));
  })
);

/** Support agents can inspect any viewer's entitlement (read-only, no payment data). */
subscriptionRouter.get(
  '/support/subscriptions/:userId',
  authenticate,
  requireRole('subscription_support', 'admin'),
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const user = db.prepare('SELECT id, email, display_name FROM users WHERE id = ?').get(String(req.params.userId));
    if (!user) throw errors.notFound('User not found');
    ok(res, { user, entitlement: evaluateEntitlement(db, String(req.params.userId)) });
  })
);

/** Sandbox payment provider webhook. HMAC verified, idempotent by provider event id. */
subscriptionRouter.post(
  '/webhooks/payments',
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db as Db;
    const raw = (req as unknown as { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
    verifyWebhookSignature(raw, req.headers['x-streamsphere-signature'] as string | undefined);
    const schema = z.object({
      id: z.string().min(3).max(120),
      type: z.enum(['checkout.completed', 'invoice.paid', 'subscription.canceled', 'subscription.expired']),
      data: z
        .object({
          providerRef: z.string().max(120).optional(),
          userId: z.string().max(64).optional(),
          planCode: z.string().max(32).optional(),
          subscriptionId: z.string().max(64).optional(),
          periodEnd: z.string().optional()
        })
        .default({})
    });
    const event = schema.parse(req.body);
    const result = handlePaymentEvent(db, event);
    ok(res, { received: true, ...result });
  })
);
