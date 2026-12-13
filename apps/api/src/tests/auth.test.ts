import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { setup, login, PASSWORD } from './helpers.js';

describe('Authentication and session lifecycle', () => {
  it('registers a viewer with a strong password and rejects a weak one', async () => {
    const { app } = setup();
    const weak = await request(app).post('/api/v1/auth/register').send({ email: 'weak@example.com', password: 'short', displayName: 'Weak' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');

    const created = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'New.Viewer@Example.com', password: 'LongEnough123', displayName: 'New Viewer' });
    expect(created.status).toBe(201);
    expect(created.body.data.user.email).toBe('new.viewer@example.com');
    expect(created.body.data.user.role).toBe('viewer');
    expect(created.body.data.tokens.accessToken).toBeTruthy();
    expect(created.body.data.tokens.refreshToken).toBeTruthy();
  });

  it('rejects duplicate registration and wrong credentials without leaking which failed', async () => {
    const { app } = setup();
    const duplicate = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'viewer@streamsphere.dev', password: 'LongEnough123', displayName: 'Dup' });
    expect(duplicate.status).toBe(409);

    const wrong = await request(app).post('/api/v1/auth/login').send({ email: 'viewer@streamsphere.dev', password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.message).toMatch(/incorrect/i);

    const unknown = await request(app).post('/api/v1/auth/login').send({ email: 'ghost@streamsphere.dev', password: 'nope' });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
  });

  it('rotates refresh tokens and revokes the family when a used token is replayed', async () => {
    const { app } = setup();
    const session = await login(app, 'viewer');
    const first = session.tokens.refreshToken;

    const rotated = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: first });
    expect(rotated.status).toBe(200);
    const second = rotated.body.data.tokens.refreshToken;
    expect(second).not.toBe(first);

    const replay = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: first });
    expect(replay.status).toBe(401);
    expect(replay.body.error.message).toMatch(/already been used/i);

    // The family was revoked, so even the newest token is now unusable.
    const afterReuse = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: second });
    expect(afterReuse.status).toBe(401);
  });

  it('logs out (revokes refresh token) and rejects invalid access tokens', async () => {
    const { app } = setup();
    const session = await login(app, 'viewer');
    const logout = await request(app).post('/api/v1/auth/logout').send({ refreshToken: session.tokens.refreshToken });
    expect(logout.status).toBe(200);
    expect(logout.body.data.revoked).toBe(true);

    const reuse = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: session.tokens.refreshToken });
    expect(reuse.status).toBe(401);

    const badToken = await request(app).get('/api/v1/auth/me').set('authorization', 'Bearer not-a-jwt');
    expect(badToken.status).toBe(401);
  });

  it('returns profile, permissions and entitlement for the current viewer', async () => {
    const { app } = setup();
    const session = await login(app, 'viewer');
    const me = await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${session.tokens.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.role).toBe('viewer');
    expect(me.body.data.permissions).toContain('playback:play');
    expect(me.body.data.entitlement.active).toBe(true);
    expect(me.body.data.entitlement.planCode).toBe('standard');
  });

  it('never exposes stack traces or secrets in error responses', async () => {
    const { app } = setup();
    const response = await request(app).post('/api/v1/auth/login').send({ email: 'x@y.com', password: 'bad' });
    expect(JSON.stringify(response.body)).not.toContain('at ');
    expect(response.body.requestId).toBeTruthy();
    expect(response.headers['x-request-id']).toBe(response.body.requestId);
  });
});
