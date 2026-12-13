import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { setup, login, auth } from './helpers.js';

describe('Playlists and ownership isolation', () => {
  it('lists, creates and updates playlists with validation', async () => {
    const { app } = setup();
    const viewer = await login(app, 'viewer');
    const token = viewer.tokens.accessToken;

    const list = await request(app).get('/api/v1/playlists').set(auth(token));
    expect(list.status).toBe(200);
    expect(list.body.data[0].name).toBe('Weekend Queue');
    expect(list.body.data[0].itemCount).toBe(1);

    const invalid = await request(app).post('/api/v1/playlists').set(auth(token)).send({ name: '' });
    expect(invalid.status).toBe(400);

    const created = await request(app).post('/api/v1/playlists').set(auth(token)).send({ name: 'Sci-Fi Night', description: 'Queue' });
    expect(created.status).toBe(201);
    expect(created.body.data.items).toEqual([]);

    const updated = await request(app).patch(`/api/v1/playlists/${created.body.data.id}`).set(auth(token)).send({ isPublic: true });
    expect(updated.body.data.isPublic).toBe(true);
  });

  it('adds, deduplicates and removes items while compacting positions', async () => {
    const { app } = setup();
    const viewer = await login(app, 'viewer');
    const token = viewer.tokens.accessToken;
    const playlist = await request(app).post('/api/v1/playlists').set(auth(token)).send({ name: 'Queue' });
    const id = playlist.body.data.id;

    for (const titleId of ['title_001', 'title_002', 'title_003']) {
      const added = await request(app).post(`/api/v1/playlists/${id}/items`).set(auth(token)).send({ titleId });
      expect(added.status).toBe(201);
    }

    const duplicate = await request(app).post(`/api/v1/playlists/${id}/items`).set(auth(token)).send({ titleId: 'title_001' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ALREADY_IN_PLAYLIST');

    const removed = await request(app).delete(`/api/v1/playlists/${id}/items/title_001`).set(auth(token));
    expect(removed.status).toBe(200);
    expect(removed.body.data.items.map((i: { position: number }) => i.position)).toEqual([0, 1]);

    const missing = await request(app).delete(`/api/v1/playlists/${id}/items/title_099`).set(auth(token));
    expect(missing.status).toBe(404);

    const draftTitle = await request(app).post(`/api/v1/playlists/${id}/items`).set(auth(token)).send({ titleId: 'title_010' });
    expect(draftTitle.status).toBe(404);
  });

  it('prevents users from reading or mutating another user’s playlist', async () => {
    const { app } = setup();
    const viewer = await login(app, 'viewer');
    const other = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'intruder@example.com', password: 'LongEnough123', displayName: 'Intruder' });
    const otherToken = other.body.data.tokens.accessToken;

    const read = await request(app).get('/api/v1/playlists/playlist_0001').set(auth(otherToken));
    expect(read.status).toBe(404);

    const remove = await request(app).delete('/api/v1/playlists/playlist_0001').set(auth(otherToken));
    expect(remove.status).toBe(404);

    const owner = await request(app).get('/api/v1/playlists/playlist_0001').set(auth(viewer.tokens.accessToken));
    expect(owner.status).toBe(200);
  });

  it('requires authentication for playlist APIs', async () => {
    const { app } = setup();
    const response = await request(app).get('/api/v1/playlists');
    expect(response.status).toBe(401);
  });
});
