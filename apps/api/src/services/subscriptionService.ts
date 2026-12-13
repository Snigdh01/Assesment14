import { config } from '../config.js';
import type { Db } from '../db/index.js';
import { transaction } from '../db/index.js';
import { errors } from '../lib/errors.js';
import { daysAfter, hmac, nowIso, safeEqual, token, uuid } from '../lib/ids.js';
import { logger } from '../lib/logger.js';

export interface PlanRow {
  id: string;
  code: string;
  name: string;
  price_cents: number;
  currency: string;
  billing_interval: 'month' | 'year';
  max_streams: number;
  max_quality: string;
  trial_days: number;
}

export interface SubscriptionRow {
  id: string;
  user_id: string;
  plan_id: string;
  status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired';
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: number;
  provider: string;
  provider_ref: string;
}

export interface Entitlement {
  active: boolean;
  inGrace: boolean;
  status: 'none' | 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired';
  subscriptionId: string | null;
  planCode: string | null;
  maxStreams: number;
  maxQuality: string;
  currentPeriodEnd: string | null;
  daysRemaining: number | null;
}

export function listPlans(db: Db): PlanRow[] {
  return db.prepare('SELECT * FROM plans WHERE active = 1 ORDER BY price_cents ASC').all() as unknown as PlanRow[];
}

/** Grace window applied only to past_due subscriptions before hard expiry. */
const GRACE_DAYS = 3;

export function getSubscription(db: Db, userId: string): SubscriptionRow | null {
  return (db
    .prepare(
      `SELECT * FROM subscriptions
       WHERE user_id = ? AND status IN ('trialing','active','past_due')
       ORDER BY current_period_end DESC LIMIT 1`
    )
    .get(userId) ?? null) as SubscriptionRow | null;
}

export function evaluateEntitlement(db: Db, userId: string, at = new Date()): Entitlement {
  const sub = getSubscription(db, userId);
  const empty: Entitlement = {
    active: false,
    inGrace: false,
    status: 'none',
    subscriptionId: null,
    planCode: null,
    maxStreams: 0,
    maxQuality: 'none',
    currentPeriodEnd: null,
    daysRemaining: null
  };
  if (!sub) {
    const last = db
      .prepare('SELECT status FROM subscriptions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(userId) as { status: Entitlement['status'] } | undefined;
    return { ...empty, status: last?.status ?? 'none' };
  }
  const plan = db.prepare('SELECT * FROM plans WHERE id = ?').get(sub.plan_id) as unknown as PlanRow;
  const end = new Date(sub.current_period_end).getTime();
  const graceEnd = sub.status === 'past_due' ? end + GRACE_DAYS * 86400 * 1000 : end;
  const now = at.getTime();
  const active = now < graceEnd;
  return {
    active,
    inGrace: active && now >= end,
    status: active ? sub.status : 'expired',
    subscriptionId: sub.id,
    planCode: plan?.code ?? null,
    maxStreams: active ? plan?.max_streams ?? 0 : 0,
    maxQuality: active ? plan?.max_quality ?? 'none' : 'none',
    currentPeriodEnd: sub.current_period_end,
    daysRemaining: active ? Math.max(0, Math.ceil((end - now) / 86400000)) : 0
  };
}

/**
 * Move lapsed subscriptions to `expired` and revoke every active playback session
 * belonging to them. Safe to call repeatedly (sweeper, worker, login, playback).
 */
export function expireLapsedSubscriptions(db: Db, at = new Date()): number {
  const now = at.toISOString();
  const candidates = db
    .prepare(`SELECT * FROM subscriptions WHERE status IN ('trialing','active','past_due')`)
    .all() as unknown as SubscriptionRow[];
  let expired = 0;
  for (const sub of candidates) {
    const end = new Date(sub.current_period_end).getTime();
    const limit = sub.status === 'past_due' ? end + GRACE_DAYS * 86400 * 1000 : end;
    if (at.getTime() < limit) continue;
    transaction(db, () => {
      db.prepare(`UPDATE subscriptions SET status = 'expired', updated_at = ? WHERE id = ?`).run(now, sub.id);
      const sessions = db
        .prepare(`SELECT id FROM playback_sessions WHERE user_id = ? AND status = 'active'`)
        .all(sub.user_id) as Array<{ id: string }>;
      for (const s of sessions) {
        db.prepare(`UPDATE playback_sessions SET status = 'revoked', ended_at = ?, end_reason = 'subscription_expired' WHERE id = ?`).run(now, s.id);
        db.prepare(`UPDATE playback_tokens SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL`).run(now, s.id);
      }
      db.prepare(
        `INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id, metadata, request_id, created_at)
         VALUES (?,?,?,?,?,?,?,?)`
      ).run(uuid(), null, 'subscription.expired', 'subscription', sub.id, JSON.stringify({ userId: sub.user_id }), 'sweeper', now);
    });
    expired += 1;
  }
  if (expired) logger.info('Expired lapsed subscriptions', { count: expired });
  return expired;
}

export function assertEntitled(db: Db, userId: string, accessTier: 'free' | 'premium'): Entitlement {
  expireLapsedSubscriptions(db);
  const entitlement = evaluateEntitlement(db, userId);
  if (accessTier === 'premium' && !entitlement.active) throw errors.entitlement();
  return entitlement;
}

export function canAccessPlanQuality(entitlement: Entitlement, requested: string): boolean {
  const order = ['480p', '720p', '1080p', '2160p'];
  return order.indexOf(requested) <= order.indexOf(entitlement.maxQuality);
}

export function createCheckout(db: Db, userId: string, planCode: string) {
  expireLapsedSubscriptions(db);
  const plan = db.prepare('SELECT * FROM plans WHERE code = ? AND active = 1').get(planCode) as unknown as PlanRow | undefined;
  if (!plan) throw errors.notFound('Plan not found');
  const existing = getSubscription(db, userId);
  if (existing && evaluateEntitlement(db, userId).active) {
    throw errors.conflict('You already have an active subscription', 'SUBSCRIPTION_EXISTS');
  }
  const checkoutId = `cs_test_${token(12)}`;
  const now = nowIso();
  db.prepare(
    `INSERT INTO outbox (id, type, payload, status, attempts, created_at) VALUES (?,?,?,?,?,?)`
  ).run(uuid(), 'email.checkout_created', JSON.stringify({ userId, planCode, checkoutId }), 'pending', 0, now);
  return {
    checkoutId,
    provider: 'sandbox',
    plan: { code: plan.code, name: plan.name, priceCents: plan.price_cents, currency: plan.currency, interval: plan.billing_interval },
    checkoutUrl: `https://sandbox.payments.test/checkout/${checkoutId}`,
    expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString()
  };
}

export interface PaymentEvent {
  id: string;
  type: 'checkout.completed' | 'invoice.paid' | 'subscription.canceled' | 'subscription.expired';
  data: {
    providerRef?: string;
    userId?: string;
    planCode?: string;
    subscriptionId?: string;
    periodEnd?: string;
  };
}

export function verifyWebhookSignature(rawBody: string, signature: string | undefined): void {
  if (!signature) throw errors.unauthorized('Missing webhook signature');
  const expected = hmac(config.paymentWebhookSecret, rawBody);
  if (!safeEqual(expected, signature.replace(/^sha256=/, ''))) {
    throw errors.unauthorized('Invalid webhook signature');
  }
}

/** Idempotent webhook processing keyed on provider event id. */
export function handlePaymentEvent(db: Db, event: PaymentEvent): { duplicate: boolean; subscriptionId?: string } {
  const existing = db.prepare('SELECT id FROM payment_events WHERE provider_event_id = ?').get(event.id);
  if (existing) return { duplicate: true };

  return transaction(db, () => {
    const now = nowIso();
    let subscriptionId: string | undefined;

    if (event.type === 'checkout.completed' || event.type === 'invoice.paid') {
      const userId = event.data.userId;
      const planCode = event.data.planCode;
      if (!userId || !planCode) throw errors.badRequest('Event is missing userId or planCode');
      const user = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
      if (!user) throw errors.badRequest('Unknown user in payment event');
      const plan = db.prepare('SELECT * FROM plans WHERE code = ?').get(planCode) as unknown as PlanRow | undefined;
      if (!plan) throw errors.badRequest('Unknown plan in payment event');
      const providerRef = event.data.providerRef ?? `sandbox_${uuid()}`;

      let sub = getSubscription(db, userId);
      if (!sub) {
        const start = new Date();
        const trialEnd = new Date(start.getTime() + plan.trial_days * 86400 * 1000);
        const periodEnd =
          plan.trial_days > 0
            ? trialEnd
            : new Date(start.getTime() + (plan.billing_interval === 'year' ? 365 : 30) * 86400 * 1000);
        const status = plan.trial_days > 0 ? 'trialing' : 'active';
        const id = uuid();
        db.prepare(
          `INSERT INTO subscriptions (id, user_id, plan_id, status, current_period_start, current_period_end, cancel_at_period_end, provider, provider_ref, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`
        ).run(id, userId, plan.id, status, now, periodEnd.toISOString(), 0, 'sandbox', providerRef, now, now);
        subscriptionId = id;
        db.prepare('INSERT INTO outbox (id, type, payload, status, attempts, created_at) VALUES (?,?,?,?,?,?)')
          .run(uuid(), 'email.subscription_started', JSON.stringify({ userId, planCode, status }), 'pending', 0, now);
      } else {
        subscriptionId = sub.id;
        if (event.type === 'invoice.paid') {
          const end = new Date(sub.current_period_end);
          const next = new Date(end.getTime() + (plan.billing_interval === 'year' ? 365 : 30) * 86400 * 1000);
          db.prepare(`UPDATE subscriptions SET status = 'active', current_period_end = ?, updated_at = ? WHERE id = ?`)
            .run(next.toISOString(), now, sub.id);
        } else if (sub.status === 'expired') {
          db.prepare(`UPDATE subscriptions SET status = 'active', current_period_start = ?, current_period_end = ?, updated_at = ? WHERE id = ?`)
            .run(now, daysAfter(plan.billing_interval === 'year' ? 365 : 30), now, sub.id);
        }
      }
    } else if (event.type === 'subscription.canceled') {
      const sub = findEventSubscription(db, event);
      if (sub) {
        db.prepare('UPDATE subscriptions SET cancel_at_period_end = 1, updated_at = ? WHERE id = ?').run(now, sub.id);
        subscriptionId = sub.id;
      }
    } else if (event.type === 'subscription.expired') {
      const sub = findEventSubscription(db, event);
      if (sub) {
        db.prepare(`UPDATE subscriptions SET status = 'expired', updated_at = ? WHERE id = ?`).run(now, sub.id);
        db.prepare(`UPDATE playback_sessions SET status = 'revoked', ended_at = ?, end_reason = 'subscription_expired' WHERE user_id = ? AND status = 'active'`)
          .run(now, sub.user_id);
        db.prepare(`UPDATE playback_tokens SET revoked_at = ? WHERE session_id IN (SELECT id FROM playback_sessions WHERE user_id = ?) AND revoked_at IS NULL`)
          .run(now, sub.user_id);
        subscriptionId = sub.id;
      }
    }

    db.prepare('INSERT INTO payment_events (id, provider_event_id, type, payload, processed_at) VALUES (?,?,?,?,?)')
      .run(uuid(), event.id, event.type, JSON.stringify(event), now);
    return { duplicate: false, subscriptionId };
  });
}

function findEventSubscription(db: Db, event: PaymentEvent): SubscriptionRow | null {
  if (event.data.subscriptionId) {
    return (db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(event.data.subscriptionId) ?? null) as SubscriptionRow | null;
  }
  if (event.data.providerRef) {
    return (db.prepare('SELECT * FROM subscriptions WHERE provider_ref = ?').get(event.data.providerRef) ?? null) as SubscriptionRow | null;
  }
  return null;
}

export function cancelSubscription(db: Db, userId: string, immediate = false) {
  const sub = getSubscription(db, userId);
  if (!sub) throw errors.notFound('No active subscription found');
  const now = nowIso();
  db.prepare(
    `UPDATE subscriptions SET cancel_at_period_end = ?, status = ?, updated_at = ? WHERE id = ?`
  ).run(immediate ? 0 : 1, immediate ? 'canceled' : sub.status, now, sub.id);
  if (immediate) {
    db.prepare(`UPDATE playback_sessions SET status = 'revoked', ended_at = ?, end_reason = 'subscription_canceled' WHERE user_id = ? AND status = 'active'`)
      .run(now, userId);
    db.prepare(`UPDATE playback_tokens SET revoked_at = ? WHERE session_id IN (SELECT id FROM playback_sessions WHERE user_id = ?) AND revoked_at IS NULL`)
      .run(now, userId);
  }
  return { id: sub.id, cancelAtPeriodEnd: !immediate, currentPeriodEnd: sub.current_period_end };
}

export function resumeSubscription(db: Db, userId: string) {
  const sub = getSubscription(db, userId);
  if (!sub) throw errors.notFound('No subscription found');
  db.prepare('UPDATE subscriptions SET cancel_at_period_end = 0, updated_at = ? WHERE id = ?').run(nowIso(), sub.id);
  return { id: sub.id, cancelAtPeriodEnd: false };
}
