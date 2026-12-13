import type { Db } from '../db/index.js';
import { errors } from '../lib/errors.js';
import { nowIso, uuid } from '../lib/ids.js';

export function upsertProgress(
  db: Db,
  userId: string,
  input: { titleId: string; episodeId?: string | null; positionSeconds: number; durationSeconds: number; eventId?: string }
) {
  const title = db.prepare('SELECT id FROM titles WHERE id = ?').get(input.titleId);
  if (!title) throw errors.notFound('Title not found');
  if (!Number.isFinite(input.positionSeconds) || !Number.isFinite(input.durationSeconds) || input.durationSeconds <= 0) {
    throw errors.badRequest('positionSeconds and durationSeconds must be valid positive numbers');
  }
  if (input.positionSeconds < 0) throw errors.badRequest('positionSeconds cannot be negative');
  const position = Math.min(Math.round(input.positionSeconds), Math.round(input.durationSeconds));
  const duration = Math.round(input.durationSeconds);
  const episodeKey = input.episodeId ?? '';
  if (episodeKey) {
    const ep = db.prepare('SELECT id FROM episodes WHERE id = ? AND title_id = ?').get(episodeKey, input.titleId);
    if (!ep) throw errors.badRequest('Episode does not belong to this title');
  }

  // Duplicate event protection: an optional client eventId is stored in analytics only once.
  if (input.eventId && db.prepare('SELECT id FROM analytics_events WHERE id = ?').get(`prog_${input.eventId}`)) {
    return { duplicate: true, positionSeconds: position, completed: position >= duration * 0.95 };
  }

  const existing = db
    .prepare('SELECT * FROM watch_progress WHERE user_id = ? AND title_id = ? AND episode_id = ?')
    .get(userId, input.titleId, episodeKey) as { completed: number; position_seconds: number; updated_at: string } | undefined;

  // Out-of-order protection: never move a completed item backwards to unfinished.
  const completed = existing?.completed === 1 || position >= duration * 0.95;
  const now = nowIso();
  db.prepare(
    `INSERT INTO watch_progress (user_id, title_id, episode_id, position_seconds, duration_seconds, completed, updated_at)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(user_id, title_id, episode_id) DO UPDATE SET
       position_seconds = excluded.position_seconds,
       duration_seconds = excluded.duration_seconds,
       completed = excluded.completed,
       updated_at = excluded.updated_at`
  ).run(userId, input.titleId, episodeKey, position, duration, completed ? 1 : 0, now);

  if (!existing || Math.abs(existing.position_seconds - position) >= 20 || completed) {
    const eventId = input.eventId ? `prog_${input.eventId}` : uuid();
    const inserted = db
      .prepare('INSERT OR IGNORE INTO analytics_events (id, type, user_id, title_id, session_id, metadata, created_at) VALUES (?,?,?,?,?,?,?)')
      .run(eventId, completed ? 'watch_completed' : 'watch_progress', userId, input.titleId, null, JSON.stringify({ position, duration }), now);
    return { positionSeconds: position, durationSeconds: duration, completed, duplicate: Number(inserted.changes) === 0 };
  }
  return { positionSeconds: position, durationSeconds: duration, completed, duplicate: false };
}

export function getProgress(db: Db, userId: string, titleId: string) {
  const rows = db
    .prepare('SELECT * FROM watch_progress WHERE user_id = ? AND title_id = ? ORDER BY updated_at DESC')
    .all(userId, titleId) as Array<{ episode_id: string; position_seconds: number; duration_seconds: number; completed: number; updated_at: string }>;
  if (!rows.length) return { titleId, items: [], last: null };
  return {
    titleId,
    items: rows.map((r) => ({
      episodeId: r.episode_id || null,
      positionSeconds: r.position_seconds,
      durationSeconds: r.duration_seconds,
      completed: r.completed === 1,
      updatedAt: r.updated_at
    })),
    last: rows[0].episode_id || null
  };
}

export function listHistory(db: Db, userId: string, limit = 20) {
  return (
    db
      .prepare(
        `SELECT w.*, t.slug, t.name, t.poster_url FROM watch_progress w JOIN titles t ON t.id = w.title_id
         WHERE w.user_id = ? ORDER BY w.updated_at DESC LIMIT ?`
      )
      .all(userId, limit) as Array<Record<string, unknown>>
  ).map((r) => ({
    titleId: r.title_id,
    slug: r.slug,
    name: r.name,
    posterUrl: r.poster_url,
    episodeId: r.episode_id || null,
    positionSeconds: r.position_seconds,
    durationSeconds: r.duration_seconds,
    completed: Number(r.completed) === 1,
    updatedAt: r.updated_at
  }));
}
