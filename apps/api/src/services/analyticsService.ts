import type { Db } from '../db/index.js';
import { errors } from '../lib/errors.js';
import { nowIso, uuid } from '../lib/ids.js';
import { listTitles } from './catalogService.js';
import { callMediaService } from './jobService.js';
import { logger } from '../lib/logger.js';

const EVENT_TYPES = ['playback_started', 'watch_started', 'watch_progress', 'watch_completed', 'search_performed', 'title_viewed'];

export function recordEvent(
  db: Db,
  userId: string | null,
  input: { type: string; titleId?: string | null; sessionId?: string | null; metadata?: Record<string, unknown>; eventId?: string }
) {
  if (!EVENT_TYPES.includes(input.type)) throw errors.badRequest(`Unsupported event type: ${input.type}`);
  if (input.titleId) {
    const title = db.prepare('SELECT id FROM titles WHERE id = ?').get(input.titleId);
    if (!title) throw errors.badRequest('Unknown titleId');
  }
  const id = input.eventId ? `evt_${input.eventId}`.slice(0, 80) : uuid();
  db.prepare('INSERT OR IGNORE INTO analytics_events (id, type, user_id, title_id, session_id, metadata, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(id, input.type, userId, input.titleId ?? null, input.sessionId ?? null, JSON.stringify(input.metadata ?? {}), nowIso());
  return { accepted: true, id };
}

export function overview(db: Db, days = 30) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const totals = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM analytics_events WHERE type = 'playback_started' AND created_at >= ?) AS playback_starts,
        (SELECT COUNT(DISTINCT user_id) FROM analytics_events WHERE created_at >= ? AND user_id IS NOT NULL) AS active_viewers,
        (SELECT COUNT(*) FROM analytics_events WHERE type = 'watch_completed' AND created_at >= ?) AS completions,
        (SELECT COUNT(*) FROM subscriptions WHERE status IN ('active','trialing')) AS active_subscriptions,
        (SELECT COUNT(*) FROM subscriptions WHERE status = 'expired') AS expired_subscriptions,
        (SELECT COUNT(*) FROM titles WHERE status = 'published') AS published_titles`
    )
    .get(since, since, since) as Record<string, number>;

  const topTitles = db
    .prepare(
      `SELECT t.id, t.name, t.slug, COUNT(*) AS views,
              SUM(CASE WHEN e.type = 'watch_completed' THEN 1 ELSE 0 END) AS completions
       FROM analytics_events e JOIN titles t ON t.id = e.title_id
       WHERE e.type IN ('playback_started','watch_completed') AND e.created_at >= ?
       GROUP BY t.id ORDER BY views DESC LIMIT 5`
    )
    .all(since) as Array<{ id: string; name: string; slug: string; views: number; completions: number }>;

  const daily = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS starts
       FROM analytics_events WHERE type = 'playback_started' AND created_at >= ?
       GROUP BY day ORDER BY day ASC`
    )
    .all(since) as Array<{ day: string; starts: number }>;

  const planMix = db
    .prepare(
      `SELECT p.name, COUNT(*) AS subscribers FROM subscriptions s JOIN plans p ON p.id = s.plan_id
       WHERE s.status IN ('active','trialing') GROUP BY p.name ORDER BY subscribers DESC`
    )
    .all() as Array<{ name: string; subscribers: number }>;

  const jobs = db
    .prepare(`SELECT status, COUNT(*) AS count FROM processing_jobs GROUP BY status`)
    .all() as Array<{ status: string; count: number }>;

  return {
    rangeDays: days,
    totals: {
      playbackStarts: totals.playback_starts,
      activeViewers: totals.active_viewers,
      completions: totals.completions,
      activeSubscriptions: totals.active_subscriptions,
      expiredSubscriptions: totals.expired_subscriptions,
      publishedTitles: totals.published_titles,
      completionRate: totals.playback_starts ? Math.min(1, Number((totals.completions / totals.playback_starts).toFixed(3))) : 0
    },
    topTitles: topTitles.map((t) => ({ ...t, completions: Number(t.completions), views: Number(t.views) })),
    dailyStarts: daily.map((d) => ({ day: d.day, starts: Number(d.starts) })),
    planMix: planMix.map((p) => ({ plan: p.name, subscribers: Number(p.subscribers) })),
    processingJobs: Object.fromEntries(jobs.map((j) => [j.status, Number(j.count)]))
  };
}

export interface RecommendationResult {
  items: Array<{ id: string; slug: string; name: string; posterUrl: string | null; genres: string[]; reason: string; score: number }>;
  strategy: string;
  fallback: boolean;
}

/** Personalized ranking from the Python service, with a deterministic local fallback. */
export async function recommendations(db: Db, userId: string, limit = 8): Promise<RecommendationResult> {
  const catalog = listTitles(db, { page: 1, limit: 50 });
  const history = db
    .prepare(`SELECT title_id, completed, position_seconds, duration_seconds FROM watch_progress WHERE user_id = ? ORDER BY updated_at DESC LIMIT 30`)
    .all(userId) as Array<{ title_id: string; completed: number; position_seconds: number; duration_seconds: number }>;

  const payload = {
    userId,
    limit,
    history: history.map((h) => ({
      titleId: h.title_id,
      completed: h.completed === 1,
      completionRatio: Math.min(1, h.position_seconds / Math.max(1, h.duration_seconds))
    })),
    catalog: catalog.items.map((t) => ({ id: t.id, genres: t.genres, accessTier: t.accessTier, releaseYear: t.releaseYear }))
  };

  const remote = await callMediaService<{ items: Array<{ titleId: string; score: number; reason: string }>; strategy: string }>(
    '/recommendations',
    payload
  );
  const byId = new Map(catalog.items.map((t) => [t.id, t]));

  let ranked: Array<{ titleId: string; score: number; reason: string }>;
  let strategy: string;
  let fallback: boolean;
  if (remote?.items?.length) {
    ranked = remote.items;
    strategy = remote.strategy;
    fallback = false;
  } else {
    ranked = localRank(catalog.items, userId, history);
    strategy = history.length ? 'local-genre-affinity' : 'local-popularity';
    fallback = true;
    logger.warn('Recommendation fallback used', { userId, strategy });
  }

  return {
    strategy,
    fallback,
    items: ranked
      .slice(0, limit)
      .flatMap((r) => {
        const t = byId.get(r.titleId);
        if (!t) return [];
        return [{
          id: t.id,
          slug: t.slug,
          name: t.name,
          posterUrl: t.posterUrl,
          genres: t.genres,
          reason: r.reason,
          score: r.score
        }];
      })
  };
}

function localRank(
  catalog: Array<{ id: string; genres: string[]; viewCount: number; accessTier: string; releaseYear: number }>,
  userId: string,
  history: Array<{ title_id: string; completed: number }>
): Array<{ titleId: string; score: number; reason: string }> {
  const watched = new Set(history.map((h) => h.title_id));
  const affinity = new Map<string, number>();
  for (const item of catalog) {
    if (watched.has(item.id)) for (const g of item.genres) affinity.set(g, (affinity.get(g) ?? 0) + 1);
  }
  // Cold start: popularity + freshness. Warm start: genre affinity + completion history.
  if (!history.length) {
    return [...catalog]
      .sort((a, b) => b.viewCount - a.viewCount || b.releaseYear - a.releaseYear)
      .map((t) => ({ titleId: t.id, score: Number((t.viewCount + 1).toFixed(2)), reason: 'Popular with new viewers' }));
  }
  return catalog
    .filter((t) => !watched.has(t.id))
    .map((t) => {
      const score = t.genres.reduce((sum, g) => sum + (affinity.get(g) ?? 0) * 10, 0) + t.viewCount * 0.5 + t.releaseYear * 0.01;
      const genre = t.genres[0] ?? 'your history';
      return { titleId: t.id, score: Number(score.toFixed(2)), reason: `Because you watch ${genre}` };
    })
    .sort((a, b) => b.score - a.score);
}

export function synthesiseWatchHistory(db: Db, userId: string, count = 25) {
  const published = listTitles(db, { page: 1, limit: 20 }).items;
  if (!published.length) throw errors.conflict('No published titles to synthesise history from');
  const now = nowIso();
  for (let i = 0; i < count; i++) {
    const title = published[i % published.length];
    db.prepare(
      `INSERT INTO analytics_events (id, type, user_id, title_id, session_id, metadata, created_at) VALUES (?,?,?,?,?,?,?)`
    ).run(uuid(), i % 5 === 0 ? 'watch_completed' : 'watch_started', userId, title.id, null, '{"synthetic":true}', now);
  }
  return { generated: count };
}
