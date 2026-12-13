import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { setup, login, auth, signWebhook } from './helpers.js';

const PREMIUM_TITLE = 'title_001';

describe('Subscriptions, entitlements and payment webhooks', () => {
  it('lists available plans publicly', async () => {
    const { app } = setup();
    const response = await request(app).get('/api/v1/plans');
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(4);
    expect(response.body.data[0]).toHaveProperty('price_cents');
  });

  it('creates a sandbox checkout and activates the plan through an idempotent webhook', async () => {
    const { app, db } = setup();
    const registered = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'subscriber@example.com', password: 'LongEnough123', displayName: 'New Subscriber' });
    const user = registered.body.data.user;
    const access = registered.body.data.tokens.accessToken;

    const checkout = await request(app).post('/api/v1/subscriptions/checkout').set(auth(access)).send({ planCode: 'premium' });
    expect(checkout.status).toBe(201);
    expect(checkout.body.data.checkoutUrl).toContain('sandbox.payments.test');

    const event = {
      id: 'evt_checkout_001',
      type: 'checkout.completed',
      data: { userId: user.id, planCode: 'premium', providerRef: checkout.body.data.checkoutId }
    };
    const raw = JSON.stringify(event);
    const processed = await request(app)
      .post('/api/v1/webhooks/payments')
      .set('content-type', 'application/json')
      .set('x-streamsphere-signature', signWebhook(raw))
      .send(raw);
    expect(processed.status).toBe(200);
    expect(processed.body.data.duplicate).toBe(false);

    const me = await request(app).get('/api/v1/subscriptions/me').set(auth(access));
    expect(me.body.data.entitlement.active).toBe(true);
    expect(me.body.data.subscription.planCode).toBe('premium');
    expect(me.body.data.entitlement.maxStreams).toBe(4);

    const duplicate = await request(app)
      .post('/api/v1/webhooks/payments')
      .set('content-type', 'application/json')
      .set('x-streamsphere-signature', signWebhook(raw))
      .send(raw);
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.data.duplicate).toBe(true);

    const rows = db.prepare(`SELECT COUNT(*) AS c FROM payment_events WHERE provider_event_id = 'evt_checkout_001'`).get() as { c: number };
    expect(Number(rows.c)).toBe(1);

    const before = db.prepare(`SELECT current_period_end FROM subscriptions WHERE user_id = ?`).get(user.id) as { current_period_end: string };
    const invoice = {
      id: 'evt_invoice_001',
      type: 'invoice.paid',
      data: { userId: user.id, planCode: 'premium' }
    };
    const invoiceRaw = JSON.stringify(invoice);
    const renewed = await request(app)
      .post('/api/v1/webhooks/payments')
      .set('content-type', 'application/json')
      .set('x-streamsphere-signature', signWebhook(invoiceRaw))
      .send(invoiceRaw);
    expect(renewed.status).toBe(200);
    const after = db.prepare(`SELECT current_period_end FROM subscriptions WHERE user_id = ?`).get(user.id) as { current_period_end: string };
    expect(new Date(after.current_period_end).getTime()).toBeGreaterThan(new Date(before.current_period_end).getTime());
  });

  it('rejects unsigned or tampered webhooks and invalid events', async () => {
    const { app } = setup();
    const payload = JSON.stringify({ id: 'evt_bad', type: 'invoice.paid', data: { userId: 'user_1', planCode: 'basic' } });

    const unsigned = await request(app).post('/api/v1/webhooks/payments').set('content-type', 'application/json').send(payload);
    expect(unsigned.status).toBe(401);

    const tampered = await request(app)
      .post('/api/v1/webhooks/payments')
      .set('content-type', 'application/json')
      .set('x-streamsphere-signature', signWebhook(payload.replace('basic', 'premium')))
      .send(payload);
    expect(tampered.status).toBe(401);

    const malformed = JSON.stringify({ id: 'evt_bad_2', type: 'invoice.paid', data: { userId: 'user_1', planCode: 'platinum' } });
    const unknownPlan = await request(app)
      .post('/api/v1/webhooks/payments')
      .set('content-type', 'application/json')
      .set('x-streamsphere-signature', signWebhook(malformed))
      .send(malformed);
    expect(unknownPlan.status).toBe(400);

    const abusePayload = JSON.stringify({ id: 'evt_x', type: 'drop_database', data: {} });
    const abuse = await request(app)
      .post('/api/v1/webhooks/payments')
      .set('content-type', 'application/json')
      .set('x-streamsphere-signature', signWebhook(abusePayload))
      .send(abusePayload);
    expect(abuse.status).toBe(400);
  });

  it('cancels at period end without immediately losing entitlement, and can be resumed', async () => {
    const { app } = setup();
    const viewer = await login(app, 'viewer');
    const token = viewer.tokens.accessToken;

    const canceled = await request(app).post('/api/v1/subscriptions/me/cancel').set(auth(token)).send({});
    expect(canceled.status).toBe(200);
    expect(canceled.body.data.cancelAtPeriodEnd).toBe(true);

    const me = await request(app).get('/api/v1/subscriptions/me').set(auth(token));
    expect(me.body.data.entitlement.active).toBe(true);
    expect(me.body.data.subscription.cancelAtPeriodEnd).toBe(true);

    const resumed = await request(app).post('/api/v1/subscriptions/me/resume').set(auth(token));
    expect(resumed.status).toBe(200);
    expect(resumed.body.data.cancelAtPeriodEnd).toBe(false);
  });

  it('revokes live playback immediately on an immediate cancellation', async () => {
    const { app } = setup();
    const viewer = await login(app, 'viewer');
    const token = viewer.tokens.accessToken;
    const session = await request(app)
      .post('/api/v1/playback/sessions')
      .set(auth(token))
      .send({ titleId: PREMIUM_TITLE, fingerprint: 'fp-cancel' });
    const issued = await request(app)
      .post(`/api/v1/playback/sessions/${session.body.data.session.id}/token`)
      .set(auth(token));

    const cancel = await request(app).post('/api/v1/subscriptions/me/cancel').set(auth(token)).send({ immediate: true });
    expect(cancel.status).toBe(200);

    const stream = await request(app).get(`/api/v1/playback/stream?token=${encodeURIComponent(issued.body.data.token)}`);
    expect(stream.status).toBe(403);
  });

  it('allows support agents to inspect entitlements but not viewers to inspect others', async () => {
    const { app } = setup();
    const viewer = await login(app, 'viewer');
    const support = await login(app, 'subscription_support');

    const allowed = await request(app).get('/api/v1/support/subscriptions/user_1').set(auth(support.tokens.accessToken));
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.entitlement.planCode).toBe('standard');

    const denied = await request(app).get('/api/v1/support/subscriptions/user_1').set(auth(viewer.tokens.accessToken));
    expect(denied.status).toBe(403);

    const missing = await request(app).get('/api/v1/support/subscriptions/user_999').set(auth(support.tokens.accessToken));
    expect(missing.status).toBe(404);
  });
});
