import type { Db } from '../db/index.js';
import { errors } from '../lib/errors.js';
import { nowIso, uuid } from '../lib/ids.js';

const MAX_ITEMS = 100;

interface PlaylistRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  is_public: number;
  created_at: string;
  updated_at: string;
}

function serialize(row: PlaylistRow, items?: unknown[]) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isPublic: row.is_public === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(items ? { items } : {})
  };
}

function owned(db: Db, userId: string, playlistId: string): PlaylistRow {
  const row = db.prepare('SELECT * FROM playlists WHERE id = ? AND user_id = ?').get(playlistId, userId) as PlaylistRow | undefined;
  if (!row) throw errors.notFound('Playlist not found');
  return row;
}

function itemsFor(db: Db, playlistId: string) {
  return (
    db
      .prepare(
        `SELECT pi.id, pi.position, pi.added_at, t.id AS title_id, t.slug, t.name, t.poster_url, t.kind, t.access_tier, t.release_year
         FROM playlist_items pi JOIN titles t ON t.id = pi.title_id
         WHERE pi.playlist_id = ? ORDER BY pi.position ASC`
      )
      .all(playlistId) as Array<Record<string, unknown>>
  ).map((r) => ({
    itemId: r.id,
    position: r.position,
    addedAt: r.added_at,
    title: {
      id: r.title_id,
      slug: r.slug,
      name: r.name,
      posterUrl: r.poster_url,
      kind: r.kind,
      accessTier: r.access_tier,
      releaseYear: r.release_year
    }
  }));
}

export function listPlaylists(db: Db, userId: string) {
  const rows = db.prepare('SELECT * FROM playlists WHERE user_id = ? ORDER BY updated_at DESC').all(userId) as unknown as PlaylistRow[];
  return rows.map((r) => ({ ...serialize(r), itemCount: itemsFor(db, r.id).length }));
}

export function getPlaylist(db: Db, userId: string, playlistId: string) {
  return serialize(owned(db, userId, playlistId), itemsFor(db, playlistId));
}

export function createPlaylist(db: Db, userId: string, input: { name: string; description?: string; isPublic?: boolean }) {
  const count = Number((db.prepare('SELECT COUNT(*) AS c FROM playlists WHERE user_id = ?').get(userId) as { c: number }).c);
  if (count >= 50) throw errors.conflict('Playlist limit reached (50)', 'PLAYLIST_LIMIT');
  const id = uuid();
  const now = nowIso();
  db.prepare('INSERT INTO playlists (id, user_id, name, description, is_public, created_at, updated_at) VALUES (?,?,?,?,?,?,?)')
    .run(id, userId, input.name, input.description ?? '', input.isPublic ? 1 : 0, now, now);
  return getPlaylist(db, userId, id);
}

export function updatePlaylist(db: Db, userId: string, playlistId: string, patch: { name?: string; description?: string; isPublic?: boolean }) {
  owned(db, userId, playlistId);
  db.prepare(
    `UPDATE playlists SET name = COALESCE(?, name), description = COALESCE(?, description), is_public = COALESCE(?, is_public), updated_at = ? WHERE id = ?`
  ).run(patch.name ?? null, patch.description ?? null, patch.isPublic === undefined ? null : patch.isPublic ? 1 : 0, nowIso(), playlistId);
  return getPlaylist(db, userId, playlistId);
}

export function deletePlaylist(db: Db, userId: string, playlistId: string) {
  owned(db, userId, playlistId);
  db.prepare('DELETE FROM playlists WHERE id = ?').run(playlistId);
}

export function addItem(db: Db, userId: string, playlistId: string, titleId: string) {
  owned(db, userId, playlistId);
  const title = db.prepare(`SELECT id FROM titles WHERE id = ? AND status = 'published'`).get(titleId);
  if (!title) throw errors.notFound('Title not found or not published');
  const count = Number((db.prepare('SELECT COUNT(*) AS c FROM playlist_items WHERE playlist_id = ?').get(playlistId) as { c: number }).c);
  if (count >= MAX_ITEMS) throw errors.conflict(`A playlist can hold at most ${MAX_ITEMS} titles`, 'PLAYLIST_FULL');
  if (db.prepare('SELECT id FROM playlist_items WHERE playlist_id = ? AND title_id = ?').get(playlistId, titleId)) {
    throw errors.conflict('Title is already in this playlist', 'ALREADY_IN_PLAYLIST');
  }
  db.prepare('INSERT INTO playlist_items (id, playlist_id, title_id, position, added_at) VALUES (?,?,?,?,?)')
    .run(uuid(), playlistId, titleId, count, nowIso());
  db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(nowIso(), playlistId);
  return getPlaylist(db, userId, playlistId);
}

export function removeItem(db: Db, userId: string, playlistId: string, titleId: string) {
  owned(db, userId, playlistId);
  const result = db.prepare('DELETE FROM playlist_items WHERE playlist_id = ? AND title_id = ?').run(playlistId, titleId);
  if (Number(result.changes) === 0) throw errors.notFound('Title is not in this playlist');
  const remaining = db.prepare('SELECT id FROM playlist_items WHERE playlist_id = ? ORDER BY position').all(playlistId) as Array<{ id: string }>;
  remaining.forEach((row, index) => db.prepare('UPDATE playlist_items SET position = ? WHERE id = ?').run(index, row.id));
  db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(nowIso(), playlistId);
  return getPlaylist(db, userId, playlistId);
}
