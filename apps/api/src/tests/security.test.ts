import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { setup, login, auth } from './helpers.js';

describe('RBAC, content administration and audit', () => {
  it('restricts title creation to content editors and admins', async () => {
    const { app } = setup();
    const viewer = await login(app, 'viewer');
    const ops = await login(app, 'media_ops');
    const editor = await login(app, 'content_editor');

    const body = { name: 'Restricted Test', kind: 'movie', releaseYear: 2026, accessTier: 'premium' };
    expect((await request(app).post('/api/v1/admin/titles').set(auth(viewer.tokens.accessToken)).send(body)).status).toBe(403);
    expect((await request(app).post('/api/v1/admin/titles').set(auth(ops.tokens.accessToken)).send(body)).status).toBe(403);

    const created = await request(app).post('/api/v1/admin/titles').set(auth(editor.tokens.accessToken)).send(body);
    expect(created.status).toBe(201);
    expect(created.body.data.id).toBeTruthy();
  });

  it('validates metadata and rejects publishing a title without a ready rendition', async () => {
    const { app } = setup();
    const editor = await login(app, 'content_editor');

    const invalid = await request(app)
      .post('/api/v1/admin/titles')
      .set(auth(editor.tokens.accessToken))
      .send({ name: 'Bad Year', kind: 'movie', releaseYear: 1200 });
    expect(invalid.status).toBe(400);

    const created = await request(app)
      .post('/api/v1/admin/titles')
      .set(auth(editor.tokens.accessToken))
      .send({ name: 'Awaiting Media', kind: 'movie', releaseYear: 2026 });
    const publish = await request(app).post(`/api/v1/admin/titles/${created.body.data.id}/publish`).set(auth(editor.tokens.accessToken));
    expect(publish.status).toBe(409);
    expect(publish.body.error.code).toBe('NOT_READY_TO_PUBLISH');
  });

  it('publishes a title once renditions are ready and records an audit trail', async () => {
    const { app, db } = setup();
    const editor = await login(app, 'content_editor');
    const admin = await login(app, 'admin');

    const created = await request(app)
      .post('/api/v1/admin/titles')
      .set(auth(editor.tokens.accessToken))
      .send({ name: 'Ready To Publish', kind: 'movie', releaseYear: 2026, genres: ['sci-fi'] });
    const id = created.body.data.id;

    db.prepare(
      `INSERT INTO media_assets (id, title_id, kind, storage_key, mime_type, bytes, status, created_at, updated_at)
       VALUES ('asset_test_pub', ?, 'source', 'sources/test-pub.mp4', 'video/mp4', 2048, 'ready', ?, ?)`
    ).run(id, new Date().toISOString(), new Date().toISOString());
    db.prepare(
      `INSERT INTO renditions (id, asset_id, title_id, resolution, bitrate_kbps, codec, manifest_key, status, created_at)
       VALUES ('rend_test_pub', 'asset_test_pub', ?, '1080p', 5000, 'h264', 'renditions/test/index.m3u8', 'ready', ?)`
    ).run(id, new Date().toISOString());

    const published = await request(app).post(`/api/v1/admin/titles/${id}/publish`).set(auth(editor.tokens.accessToken));
    expect(published.status).toBe(200);
    expect(published.body.data.slug).toBe('ready-to-publish');

    const publicList = await request(app).get('/api/v1/catalog/search?q=Ready To Publish');
    expect(publicList.body.data).toHaveLength(1);

    const audit = await request(app).get('/api/v1/admin/audit').set(auth(admin.tokens.accessToken));
    expect(audit.status).toBe(200);
    expect(audit.body.data.some((row: { action: string }) => row.action === 'title.published')).toBe(true);

    const editorAudit = await request(app).get('/api/v1/admin/audit').set(auth(editor.tokens.accessToken));
    expect(editorAudit.status).toBe(403);
  });

  it('adds episodes to series only and prevents duplicates', async () => {
    const { app } = setup();
    const editor = await login(app, 'content_editor');
    const token = editor.tokens.accessToken;

    const added = await request(app)
      .post('/api/v1/admin/titles/title_001/episodes')
      .set(auth(token))
      .send({ season: 3, episodeNumber: 1, name: 'Season 3 premiere', durationSeconds: 2400 });
    expect(added.status).toBe(201);

    const duplicate = await request(app)
      .post('/api/v1/admin/titles/title_001/episodes')
      .set(auth(token))
      .send({ season: 3, episodeNumber: 1, name: 'Duplicate', durationSeconds: 2400 });
    expect(duplicate.status).toBe(409);

    const movie = await request(app)
      .post('/api/v1/admin/titles/title_003/episodes')
      .set(auth(token))
      .send({ season: 1, episodeNumber: 1, name: 'Nope', durationSeconds: 2400 });
    expect(movie.status).toBe(400);
  });

  it('provides analytics to admins with the expected shape', async () => {
    const { app } = setup();
    const admin = await login(app, 'admin');
    const response = await request(app).get('/api/v1/admin/analytics/overview?days=30').set(auth(admin.tokens.accessToken));
    expect(response.status).toBe(200);
    expect(response.body.data.totals.publishedTitles).toBe(9);
    expect(response.body.data.topTitles.length).toBeGreaterThan(0);
    expect(response.body.data.planMix.length).toBeGreaterThan(0);
    expect(response.body.data.processingJobs).toBeTypeOf('object');
  });

  it('exposes health, readiness, metrics and an OpenAPI document', async () => {
    const { app } = setup();
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const ready = await request(app).get('/api/v1/ready');
    expect(ready.status).toBe(200);

    const metrics = await request(app).get('/api/v1/metrics');
    expect(metrics.status).toBe(200);
    expect(metrics.text).toContain('streamsphere_db_ready 1');

    const openapi = await request(app).get('/api/v1/openapi.json');
    expect(openapi.status).toBe(200);
    expect(openapi.body.openapi).toBe('3.0.3');
    expect(openapi.body.paths['/playback/stream']).toBeTruthy();
  });

  it('returns safe errors for malformed JSON and unknown routes', async () => {
    const { app } = setup();
    const malformed = await request(app)
      .post('/api/v1/auth/login')
      .set('content-type', 'application/json')
      .send('{"email": ');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('INVALID_JSON');

    const unknown = await request(app).get('/api/v1/does-not-exist');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');
  });
});
