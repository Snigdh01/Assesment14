import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { setup, login, auth } from './helpers.js';

describe('Catalog and metadata APIs', () => {
  it('lists only published titles with pagination metadata', async () => {
    const { app } = setup();
    const response = await request(app).get('/api/v1/catalog/titles?limit=5&page=1');
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(5);
    expect(response.body.meta.total).toBe(9);
    expect(response.body.meta.pages).toBe(2);
    expect(response.body.data.map((t: { slug: string }) => t.slug)).not.toContain('hollow-verdict');
  });

  it('clamps pagination limits to protect the database', async () => {
    const { app } = setup();
    const response = await request(app).get('/api/v1/catalog/titles?limit=500');
    expect(response.status).toBe(200);
    expect(response.body.meta.limit).toBe(50);
  });

  it('searches by name and synopsis', async () => {
    const { app } = setup();
    const byName = await request(app).get('/api/v1/catalog/search?q=orbital');
    expect(byName.status).toBe(200);
    expect(byName.body.data[0].name).toBe('Orbital Drift');

    const bySynopsis = await request(app).get('/api/v1/catalog/search?q=seismologist');
    expect(bySynopsis.body.data[0].slug).toBe('fault-lines');

    const tooShort = await request(app).get('/api/v1/catalog/search?q=a');
    expect(tooShort.status).toBe(400);
  });

  it('filters by genre and kind', async () => {
    const { app } = setup();
    const genres = await request(app).get('/api/v1/catalog/genres');
    expect(genres.status).toBe(200);
    expect(genres.body.data.find((g: { slug: string }) => g.slug === 'sci-fi').titleCount).toBeGreaterThan(0);

    const series = await request(app).get('/api/v1/catalog/titles?kind=series');
    expect(series.body.data.every((t: { kind: string }) => t.kind === 'series')).toBe(true);
  });

  it('returns title detail with episodes and playable renditions', async () => {
    const { app } = setup();
    const response = await request(app).get('/api/v1/catalog/titles/orbital-drift');
    expect(response.status).toBe(200);
    expect(response.body.data.episodes).toHaveLength(8);
    expect(response.body.data.renditions.length).toBeGreaterThanOrEqual(3);
    expect(response.body.data.playable).toBe(false); // anonymous viewer is not entitled

    const session = await login(app, 'viewer');
    const asViewer = await request(app).get('/api/v1/catalog/titles/orbital-drift').set(auth(session.tokens.accessToken));
    expect(asViewer.body.data.playable).toBe(true);
  });

  it('returns 404 for unknown slugs', async () => {
    const { app } = setup();
    const response = await request(app).get('/api/v1/catalog/titles/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('builds home rails including continue watching for signed-in viewers', async () => {
    const { app } = setup();
    const anonymous = await request(app).get('/api/v1/catalog/home');
    expect(anonymous.status).toBe(200);
    expect(anonymous.body.data.featured.slug).toBeTruthy();
    expect(anonymous.body.data.rails.map((r: { id: string }) => r.id)).not.toContain('continue-watching');

    const session = await login(app, 'viewer');
    const withUser = await request(app).get('/api/v1/catalog/home').set(auth(session.tokens.accessToken));
    const continueRail = withUser.body.data.rails.find((r: { id: string }) => r.id === 'continue-watching');
    expect(continueRail.items[0].name).toBe('Orbital Drift');
    expect(continueRail.items[0].progress.percent).toBeGreaterThan(0);
  });

  it('returns local fallback recommendations when the Python service is offline', async () => {
    const { app } = setup();
    const session = await login(app, 'viewer');
    const response = await request(app).get('/api/v1/catalog/recommendations?limit=4').set(auth(session.tokens.accessToken));
    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeLessThanOrEqual(4);
    expect(response.body.meta.fallback).toBe(true);
    expect(['local-genre-affinity', 'local-popularity']).toContain(response.body.meta.strategy);
  });

  it('rejects unauthenticated access to recommendations', async () => {
    const { app } = setup();
    const response = await request(app).get('/api/v1/catalog/recommendations');
    expect(response.status).toBe(401);
  });
});
