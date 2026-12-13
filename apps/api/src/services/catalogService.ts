import type { Db } from '../db/index.js';
import { errors } from '../lib/errors.js';
import { nowIso, slugify, uuid } from '../lib/ids.js';

export interface CatalogQuery {
  q?: string;
  genre?: string;
  kind?: string;
  sort?: 'newest' | 'name' | 'views';
  page: number;
  limit: number;
}

interface TitleRow {
  id: string;
  slug: string;
  name: string;
  synopsis: string;
  kind: string;
  release_year: number;
  maturity_rating: string;
  runtime_seconds: number | null;
  access_tier: string;
  max_quality: string;
  language: string;
  studio: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  trailer_url: string | null;
  published_at: string | null;
  genres: string | null;
  view_count: number;
  status: string;
}

const SELECT = `
  SELECT t.id, t.slug, t.name, t.synopsis, t.kind, t.release_year, t.maturity_rating, t.runtime_seconds,
         t.access_tier, t.max_quality, t.language, t.studio, t.poster_url, t.backdrop_url, t.trailer_url, t.published_at, t.status,
         (SELECT group_concat(g.name, '|') FROM title_genres tg JOIN genres g ON g.id = tg.genre_id WHERE tg.title_id = t.id) AS genres,
         (SELECT COUNT(*) FROM analytics_events e WHERE e.title_id = t.id AND e.type IN ('watch_started','watch_completed')) AS view_count
  FROM titles t`;

export function listTitles(db: Db, query: CatalogQuery, opts: { includeUnpublished?: boolean } = {}) {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (!opts.includeUnpublished) where.push(`t.status = 'published'`);
  if (query.q) {
    where.push('(t.name LIKE ? OR t.synopsis LIKE ? OR t.studio LIKE ?)');
    const like = `%${query.q.replace(/[%_]/g, '')}%`;
    params.push(like, like, like);
  }
  if (query.genre) {
    where.push('EXISTS (SELECT 1 FROM title_genres tg JOIN genres g ON g.id = tg.genre_id WHERE tg.title_id = t.id AND g.slug = ?)');
    params.push(query.genre);
  }
  if (query.kind) {
    where.push('t.kind = ?');
    params.push(query.kind);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = Number((db.prepare(`SELECT COUNT(*) AS c FROM titles t ${whereSql}`).get(...params) as { c: number }).c);

  const order =
    query.sort === 'name' ? 't.name ASC' : query.sort === 'views' ? 'view_count DESC, t.name ASC' : 't.published_at DESC, t.name ASC';
  const rows = db
    .prepare(`${SELECT} ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...params, query.limit, (query.page - 1) * query.limit) as unknown as TitleRow[];

  return {
    items: rows.map(serializeTitle),
    total,
    page: query.page,
    limit: query.limit,
    pages: Math.max(1, Math.ceil(total / query.limit))
  };
}

export function serializeTitle(row: TitleRow) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    synopsis: row.synopsis,
    kind: row.kind,
    releaseYear: row.release_year,
    maturityRating: row.maturity_rating,
    runtimeSeconds: row.runtime_seconds,
    accessTier: row.access_tier,
    maxQuality: row.max_quality,
    language: row.language,
    studio: row.studio,
    posterUrl: row.poster_url,
    backdropUrl: row.backdrop_url,
    trailerUrl: row.trailer_url,
    publishedAt: row.published_at,
    genres: row.genres ? row.genres.split('|') : [],
    viewCount: Number(row.view_count ?? 0),
    status: row.status
  };
}

export function getTitleBySlug(db: Db, slug: string) {
  const row = db.prepare(`${SELECT} WHERE t.slug = ?`).get(slug) as unknown as TitleRow | undefined;
  if (!row) throw errors.notFound('Title not found');
  const episodes = db
    .prepare('SELECT id, season, episode_number, name, synopsis, duration_seconds FROM episodes WHERE title_id = ? ORDER BY season, episode_number')
    .all(row.id) as Array<{ id: string; season: number; episode_number: number; name: string; synopsis: string; duration_seconds: number }>;
  const renditions = db
    .prepare(
      `SELECT r.id, r.resolution, r.bitrate_kbps, r.codec, r.manifest_key FROM renditions r
       WHERE r.title_id = ? AND r.status = 'ready' ORDER BY r.bitrate_kbps ASC`
    )
    .all(row.id) as Array<{ id: string; resolution: string; bitrate_kbps: number; codec: string; manifest_key: string }>;
  return {
    ...serializeTitle(row),
    episodes: episodes.map((e) => ({
      id: e.id,
      season: e.season,
      episodeNumber: e.episode_number,
      name: e.name,
      synopsis: e.synopsis,
      durationSeconds: e.duration_seconds
    })),
    renditions: renditions.map((r) => ({
      id: r.id,
      resolution: r.resolution,
      bitrateKbps: r.bitrate_kbps,
      codec: r.codec
    }))
  };
}

export function listGenres(db: Db) {
  return (db
    .prepare(
      `SELECT g.id, g.name, g.slug, COUNT(DISTINCT tg.title_id) AS title_count
       FROM genres g LEFT JOIN title_genres tg ON tg.genre_id = g.id
       LEFT JOIN titles t ON t.id = tg.title_id AND t.status = 'published'
       GROUP BY g.id ORDER BY g.name`
    )
    .all() as Array<{ id: string; name: string; slug: string; title_count: number }>)
    .map((g) => ({ id: g.id, name: g.name, slug: g.slug, titleCount: Number(g.title_count) }));
}

export function homeRails(db: Db, userId: string | null) {
  const newReleases = listTitles(db, { page: 1, limit: 8, sort: 'newest' });
  const trending = listTitles(db, { page: 1, limit: 8, sort: 'views' });
  const free = db
    .prepare(`${SELECT} WHERE t.status = 'published' AND t.access_tier = 'free' ORDER BY t.name LIMIT 8`)
    .all() as unknown as TitleRow[];
  const continueWatching = userId
    ? (db
        .prepare(
          `SELECT w.position_seconds, w.duration_seconds, w.completed, w.updated_at, t.slug, t.name, t.poster_url, t.id
           FROM watch_progress w JOIN titles t ON t.id = w.title_id
           WHERE w.user_id = ? AND w.completed = 0 AND t.status = 'published'
           ORDER BY w.updated_at DESC LIMIT 8`
        )
        .all(userId) as Array<Record<string, unknown>>)
    : [];
  return {
    featured: newReleases.items[0] ?? null,
    rails: [
      { id: 'continue-watching', title: 'Continue watching', items: continueWatching.map((r) => ({
        id: r.id, slug: r.slug, name: r.name, posterUrl: r.poster_url,
        progress: { positionSeconds: r.position_seconds, durationSeconds: r.duration_seconds, percent: Math.round((Number(r.position_seconds) / Number(r.duration_seconds)) * 100) }
      })) },
      { id: 'new-releases', title: 'New on StreamSphere', items: newReleases.items },
      { id: 'trending', title: 'Trending now', items: trending.items },
      { id: 'free', title: 'Free to watch', items: free.map(serializeTitle) }
    ].filter((r) => r.items.length > 0)
  };
}

export function createTitle(
  db: Db,
  actorId: string,
  input: {
    name: string;
    slug?: string;
    synopsis?: string;
    kind: 'movie' | 'series';
    releaseYear: number;
    maturityRating?: string;
    runtimeSeconds?: number | null;
    accessTier?: 'free' | 'premium';
    genres?: string[];
    studio?: string;
  }
) {
  const slug = input.slug ? slugify(input.slug) : slugify(input.name);
  if (!slug) throw errors.badRequest('Title name must contain letters or numbers');
  if (db.prepare('SELECT id FROM titles WHERE slug = ?').get(slug)) throw errors.conflict('A title with this slug already exists');
  const id = uuid();
  const now = nowIso();
  db.prepare(
    `INSERT INTO titles (id, slug, name, synopsis, kind, release_year, maturity_rating, runtime_seconds, status, access_tier,
      max_quality, language, studio, poster_url, backdrop_url, trailer_url, created_by, created_at, updated_at, published_at)
     VALUES (?,?,?,?,?,?,?,?,'draft',?,?,?,?,?,?,?,?,?,?,NULL)`
  ).run(
    id, slug, input.name, input.synopsis ?? '', input.kind, input.releaseYear, input.maturityRating ?? 'PG-13',
    input.runtimeSeconds ?? null, input.accessTier ?? 'premium', '1080p', 'en', input.studio ?? 'StreamSphere Originals',
    `https://cdn.streamsphere.test/posters/${slug}.jpg`, null, null, actorId, now, now
  );
  if (input.genres?.length) attachGenres(db, id, input.genres);
  audit(db, actorId, 'title.created', id, { slug });
  return id;
}

function attachGenres(db: Db, titleId: string, genreSlugs: string[]) {
  const find = db.prepare('SELECT id FROM genres WHERE slug = ? OR id = ?');
  for (const value of genreSlugs.slice(0, 5)) {
    const genre = find.get(value, value) as { id: string } | undefined;
    if (!genre) continue;
    db.prepare('INSERT OR IGNORE INTO title_genres (title_id, genre_id) VALUES (?,?)').run(titleId, genre.id);
  }
}

export function updateTitle(db: Db, actorId: string, id: string, patch: Record<string, unknown>) {
  const existing = db.prepare('SELECT * FROM titles WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) throw errors.notFound('Title not found');
  const map: Record<string, string> = {
    name: 'name', synopsis: 'synopsis', releaseYear: 'release_year', maturityRating: 'maturity_rating',
    runtimeSeconds: 'runtime_seconds', accessTier: 'access_tier', studio: 'studio', maxQuality: 'max_quality'
  };
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(map)) {
    if (patch[key] !== undefined) {
      sets.push(`${column} = ?`);
      values.push(patch[key]);
    }
  }
  if (sets.length) {
    sets.push('updated_at = ?');
    values.push(new Date().toISOString(), id);
    db.prepare(`UPDATE titles SET ${sets.join(', ')} WHERE id = ?`).run(...(values as never[]));
  }
  if (Array.isArray(patch.genres)) {
    db.prepare('DELETE FROM title_genres WHERE title_id = ?').run(id);
    attachGenres(db, id, patch.genres as string[]);
  }
  audit(db, actorId, 'title.updated', id, { fields: Object.keys(patch) });
  return db.prepare(`${SELECT} WHERE t.id = ?`).get(id) as unknown as TitleRow;
}

export function publishTitle(db: Db, actorId: string, id: string) {
  const title = db.prepare('SELECT * FROM titles WHERE id = ?').get(id) as { status: string; access_tier: string } | undefined;
  if (!title) throw errors.notFound('Title not found');
  const readyRenditions = db
    .prepare(`SELECT COUNT(*) AS c FROM renditions WHERE title_id = ? AND status = 'ready'`)
    .get(id) as { c: number };
  if (Number(readyRenditions.c) === 0) {
    throw errors.conflict('At least one ready rendition is required before publishing', 'NOT_READY_TO_PUBLISH');
  }
  const now = new Date().toISOString();
  db.prepare(`UPDATE titles SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`).run(now, now, id);
  audit(db, actorId, 'title.published', id, {});
  return getTitleBySlug(db, (db.prepare('SELECT slug FROM titles WHERE id = ?').get(id) as { slug: string }).slug);
}

export function archiveTitle(db: Db, actorId: string, id: string) {
  const result = db.prepare(`UPDATE titles SET status = 'archived', updated_at = ? WHERE id = ?`).run(new Date().toISOString(), id);
  if (Number(result.changes) === 0) throw errors.notFound('Title not found');
  audit(db, actorId, 'title.archived', id, {});
}

export function createEpisode(
  db: Db,
  actorId: string,
  titleId: string,
  input: { season: number; episodeNumber: number; name: string; synopsis?: string; durationSeconds: number }
) {
  const title = db.prepare('SELECT kind FROM titles WHERE id = ?').get(titleId) as { kind: string } | undefined;
  if (!title) throw errors.notFound('Title not found');
  if (title.kind !== 'series') throw errors.badRequest('Episodes can only be added to series');
  const id = uuid();
  try {
    db.prepare(
      'INSERT INTO episodes (id, title_id, season, episode_number, name, synopsis, duration_seconds, created_at) VALUES (?,?,?,?,?,?,?,?)'
    ).run(id, titleId, input.season, input.episodeNumber, input.name, input.synopsis ?? '', input.durationSeconds, nowIso());
  } catch {
    throw errors.conflict('That season/episode number already exists');
  }
  audit(db, actorId, 'episode.created', id, { titleId });
  return { id, ...input };
}

export function audit(db: Db, actorId: string | null, action: string, entityId: string, metadata: Record<string, unknown>, requestId?: string) {
  db.prepare(
    'INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id, metadata, request_id, created_at) VALUES (?,?,?,?,?,?,?,?)'
  ).run(uuid(), actorId, action, 'title', entityId, JSON.stringify(metadata), requestId ?? null, nowIso());
}
