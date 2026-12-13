import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { setup, login, auth } from './helpers.js';

const PREMIUM_TITLE = 'title_001';
const FREE_TITLE = 'title_002';

async function openSession(app: Parameters<typeof login>[0], token: string, fingerprint = 'fp-test-1', titleId = PREMIUM_TITLE) {
  const response = await request(app)
    .post('/api/v1/playback/sessions')
    .set(auth(token))
    .send({ titleId, fingerprint, deviceName: 'Test device' });
  return response;
}

describe('Playback authorization, entitlements and concurrency', () => {
  it('authorizes a premium title for an active subscriber and serves a signed manifest', async () => {
    const { app } = setup();
    const session = await login(app, 'viewer');
    const started = await openSession(app, session.tokens.accessToken);
    expect(started.status).toBe(201);
    expect(started.body.data.session.status).toBe('active');

    const tokenResponse = await request(app)
      .post(`/api/v1/playback/sessions/${started.body.data.session.id}/token`)
      .set(auth(session.tokens.accessToken));
    expect(tokenResponse.status).toBe(200);
    expect(tokenResponse.body.data.expiresIn).toBeLessThanOrEqual(120);
    expect(tokenResponse.body.data.manifestUrl).toContain('token=');

    const manifest = await request(app).get(`/api/v1/playback/stream?token=${encodeURIComponent(tokenResponse.body.data.token)}`);
    expect(manifest.status).toBe(200);
    expect(manifest.headers['content-type']).toContain('mpegurl');
    expect(manifest.text).toContain('#EXTM3U');
  });

  it('denies premium playback without a subscription but allows free titles', async () => {
    const { app } = setup();
    const registered = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'freeviewer@example.com', password: 'LongEnough123', displayName: 'Free Viewer' });
    const token = registered.body.data.tokens.accessToken;

    const premium = await openSession(app, token, 'fp-free-1');
    expect(premium.status).toBe(403);
    expect(premium.body.error.code).toBe('ENTITLEMENT_REQUIRED');

    const free = await openSession(app, token, 'fp-free-1', FREE_TITLE);
    expect(free.status).toBe(201);
  });

  it('blocks an expired subscriber from replaying an old signed playback URL', async () => {
    const { app, db } = setup();
    const session = await login(app, 'viewer');
    const started = await openSession(app, session.tokens.accessToken, 'fp-replay-1');
    const issued = await request(app)
      .post(`/api/v1/playback/sessions/${started.body.data.session.id}/token`)
      .set(auth(session.tokens.accessToken));
    expect(issued.status).toBe(200);

    const before = await request(app).get(`/api/v1/playback/stream?token=${encodeURIComponent(issued.body.data.token)}`);
    expect(before.status).toBe(200);

    // Subscription lapses while the signed URL is still cryptographically valid.
    db.prepare(`UPDATE subscriptions SET current_period_end = ? WHERE id = 'sub_0001'`).run(
      new Date(Date.now() - 60_000).toISOString()
    );

    const replay = await request(app).get(`/api/v1/playback/stream?token=${encodeURIComponent(issued.body.data.token)}`);
    expect(replay.status).toBe(403);
    expect(replay.body.error.code).toBe('ENTITLEMENT_REQUIRED');

    const newToken = await request(app)
      .post(`/api/v1/playback/sessions/${started.body.data.session.id}/token`)
      .set(auth(session.tokens.accessToken));
    expect(newToken.status).toBe(403);
    expect(['ENTITLEMENT_REQUIRED', 'SESSION_EXPIRED']).toContain(newToken.body.error.code);

    const sessionRow = db.prepare('SELECT status FROM playback_sessions WHERE id = ?').get(started.body.data.session.id) as { status: string };
    expect(['revoked', 'expired']).toContain(sessionRow.status);
  });

  it('enforces the concurrent stream limit and reuses a device session idempotently', async () => {
    const { app } = setup();
    const session = await login(app, 'viewer');
    const token = session.tokens.accessToken;

    const first = await openSession(app, token, 'fp-device-a');
    const second = await openSession(app, token, 'fp-device-b');
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    const third = await openSession(app, token, 'fp-device-c');
    expect(third.status).toBe(403);
    expect(third.body.error.code).toBe('DEVICE_LIMIT_REACHED');

    // Returning to the first device must not consume another slot.
    const reuse = await openSession(app, token, 'fp-device-a');
    expect(reuse.status).toBe(201);
    expect(reuse.body.data.reused).toBe(true);
    expect(reuse.body.data.session.id).toBe(first.body.data.session.id);

    await request(app).post(`/api/v1/playback/sessions/${first.body.data.session.id}/end`).set(auth(token));
    const afterEnd = await openSession(app, token, 'fp-device-c');
    expect(afterEnd.status).toBe(201);
  });

  it('rejects tampered tokens and tokens whose session has ended', async () => {
    const { app } = setup();
    const session = await login(app, 'viewer');
    const started = await openSession(app, session.tokens.accessToken, 'fp-tamper');
    const issued = await request(app)
      .post(`/api/v1/playback/sessions/${started.body.data.session.id}/token`)
      .set(auth(session.tokens.accessToken));
    const token = issued.body.data.token as string;

    const tampered = `${token.slice(0, -3)}abc`;
    const bad = await request(app).get(`/api/v1/playback/stream?token=${encodeURIComponent(tampered)}`);
    expect(bad.status).toBe(403);

    await request(app).post(`/api/v1/playback/sessions/${started.body.data.session.id}/end`).set(auth(session.tokens.accessToken));
    const replay = await request(app).get(`/api/v1/playback/stream?token=${encodeURIComponent(token)}`);
    expect(replay.status).toBe(403);
    expect(replay.body.error.code).toBe('TOKEN_REVOKED');
  });

  it('does not leak another user’s playback session', async () => {
    const { app } = setup();
    const owner = await login(app, 'viewer');
    const started = await openSession(app, owner.tokens.accessToken, 'fp-owner');

    const other = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'other@example.com', password: 'LongEnough123', displayName: 'Other' });
    const otherToken = other.body.data.tokens.accessToken;
    const response = await request(app)
      .post(`/api/v1/playback/sessions/${started.body.data.session.id}/token`)
      .set(auth(otherToken));
    expect(response.status).toBe(404);
  });

  it('synchronises progress idempotently and reports completion', async () => {
    const { app } = setup();
    const session = await login(app, 'viewer');
    const token = session.tokens.accessToken;

    const first = await request(app)
      .post('/api/v1/playback/progress')
      .set(auth(token))
      .send({ titleId: PREMIUM_TITLE, positionSeconds: 120, durationSeconds: 2400, eventId: 'evt-1' });
    expect(first.status).toBe(200);
    expect(first.body.data.positionSeconds).toBe(120);

    const duplicate = await request(app)
      .post('/api/v1/playback/progress')
      .set(auth(token))
      .send({ titleId: PREMIUM_TITLE, positionSeconds: 120, durationSeconds: 2400, eventId: 'evt-1' });
    expect(duplicate.status).toBe(200);

    const done = await request(app)
      .post('/api/v1/playback/progress')
      .set(auth(token))
      .send({ titleId: PREMIUM_TITLE, positionSeconds: 2350, durationSeconds: 2400, eventId: 'evt-2' });
    expect(done.body.data.completed).toBe(true);

    const stored = await request(app).get(`/api/v1/playback/progress/${PREMIUM_TITLE}`).set(auth(token));
    expect(stored.body.data.items[0].positionSeconds).toBe(2350);
    expect(stored.body.data.items[0].completed).toBe(true);

    const invalid = await request(app)
      .post('/api/v1/playback/progress')
      .set(auth(token))
      .send({ titleId: PREMIUM_TITLE, positionSeconds: -5, durationSeconds: 2400 });
    expect(invalid.status).toBe(400);

    const history = await request(app).get('/api/v1/playback/history').set(auth(token));
    expect(history.body.data.length).toBeGreaterThan(0);
  });
});
