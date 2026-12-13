import bcrypt from 'bcryptjs';
import type { Db } from './index.js';

const now = () => new Date().toISOString();
const id = (prefix: string, n: number) => `${prefix}_${String(n).padStart(4, '0')}`;
const DEMO_PASSWORD = 'StreamSphere@2026';

export const DEMO_ACCOUNTS = [
  { email: 'viewer@streamsphere.dev', role: 'viewer', name: 'Val Viewer' },
  { email: 'editor@streamsphere.dev', role: 'content_editor', name: 'Cora Editor' },
  { email: 'mediaops@streamsphere.dev', role: 'media_ops', name: 'Milo Ops' },
  { email: 'support@streamsphere.dev', role: 'subscription_support', name: 'Sana Support' },
  { email: 'admin@streamsphere.dev', role: 'admin', name: 'Ada Admin' }
];

const genres = ['Drama', 'Sci-Fi', 'Documentary', 'Comedy', 'Thriller', 'Animation', 'Nature', 'Crime'];

const titles = [
  ['Orbital Drift', 'orbital-drift', 'series', 2024, 'PG-13', 0, 'premium', 'A salvage crew discovers a derelict station broadcasting a signal from Earth that should not exist.'],
  ['The Quiet Kitchen', 'the-quiet-kitchen', 'series', 2023, 'PG', 0, 'free', 'A warm comedy about a night-shift diner and the regulars who keep it alive.'],
  ['Fault Lines', 'fault-lines', 'movie', 2025, 'R', 7080, 'premium', 'A seismologist races to prove a prediction model before a second fault ruptures.'],
  ['Deep Blue Atlas', 'deep-blue-atlas', 'documentary', 2024, 'G', 5400, 'free', 'A four-year survey of the abyssal plains and the creatures that glow there.'],
  ['Static Bloom', 'static-bloom', 'movie', 2022, 'PG-13', 6480, 'premium', 'A sound engineer begins hearing a melody hidden inside city noise.'],
  ['Neon Cartography', 'neon-cartography', 'movie', 2026, 'PG-13', 7800, 'premium', 'A courier maps a megacity that rearranges itself overnight.'],
  ['Paper Lungs', 'paper-lungs', 'series', 2025, 'PG-13', 0, 'premium', 'Three siblings return to a mill town to settle an inheritance that refuses to stay settled.'],
  ['Chromatic', 'chromatic', 'animation', 2023, 'G', 4320, 'free', 'A young painter discovers colours have opinions.'],
  ['The Long Thaw', 'the-long-thaw', 'documentary', 2026, 'G', 5100, 'free', 'Permafrost researchers document a changing Arctic across five seasons.'],
  ['Hollow Verdict', 'hollow-verdict', 'movie', 2024, 'R', 7260, 'premium', 'A juror with a photographic memory realises the trial is a rehearsal.']
] as const;

/** Deterministic synthetic seed data (no real PII). */
export function seedDatabase(db: Db): void {
  const ts = now();
  const hash = bcrypt.hashSync(DEMO_PASSWORD, 8);

  db.prepare('INSERT INTO genres (id, name, slug) VALUES (?,?,?)').run('genre_1', 'Drama', 'drama');
  db.prepare('INSERT INTO genres (id, name, slug) VALUES (?,?,?)').run('genre_2', 'Sci-Fi', 'sci-fi');
  const genreIds: string[] = [];
  genres.forEach((g, i) => {
    const gid = `genre_${i + 1}`;
    genreIds.push(gid);
    db.prepare('INSERT OR IGNORE INTO genres (id, name, slug) VALUES (?,?,?)').run(gid, g, g.toLowerCase().replace(/\s+/g, '-'));
  });

  const users: Record<string, string> = {};
  DEMO_ACCOUNTS.forEach((u, i) => {
    const uid = `user_${i + 1}`;
    users[u.role] = uid;
    db.prepare(
      'INSERT INTO users (id, email, password_hash, display_name, role, created_at, updated_at) VALUES (?,?,?,?,?,?,?)'
    ).run(uid, u.email, hash, u.name, u.role, ts, ts);
  });

  const plans = [
    ['plan_basic', 'basic', 'Basic', 699, 'USD', 'month', 1, '720p', 0],
    ['plan_standard', 'standard', 'Standard', 1299, 'USD', 'month', 2, '1080p', 7],
    ['plan_premium', 'premium', 'Premium', 1799, 'USD', 'month', 4, '2160p', 7],
    ['plan_annual', 'annual', 'Annual Premium', 17900, 'USD', 'year', 4, '2160p', 0]
  ] as const;
  plans.forEach(([pid, code, name, price, currency, interval, streams, quality, trial]) => {
    db.prepare(
      'INSERT INTO plans (id, code, name, price_cents, currency, billing_interval, max_streams, max_quality, trial_days, active) VALUES (?,?,?,?,?,?,?,?,?,1)'
    ).run(pid, code, name, price, currency, interval, streams, quality, trial);
  });

  const titleIds: string[] = [];
  titles.forEach((t, i) => {
    const [name, slug, kind, year, rating, runtime, tier, synopsis] = t;
    const tid = `title_${String(i + 1).padStart(3, '0')}`;
    titleIds.push(tid);
    const status = i === 9 ? 'draft' : 'published';
    db.prepare(
      `INSERT INTO titles (id, slug, name, synopsis, kind, release_year, maturity_rating, runtime_seconds, status, access_tier,
        max_quality, language, studio, poster_url, backdrop_url, trailer_url, created_by, created_at, updated_at, published_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      tid, slug, name, synopsis, kind === 'series' ? 'series' : 'movie', year, rating,
      runtime || null, status, tier, '2160p', 'en', 'StreamSphere Originals',
      `https://cdn.streamsphere.test/posters/${slug}.jpg`, `https://cdn.streamsphere.test/backdrops/${slug}.jpg`,
      `https://cdn.streamsphere.test/trailers/${slug}.mp4`, users.admin, ts, ts, status === 'published' ? ts : null
    );
    db.prepare('INSERT INTO title_genres (title_id, genre_id) VALUES (?,?)').run(tid, genreIds[i % genreIds.length]);
    if (i % 3 === 0) db.prepare('INSERT OR IGNORE INTO title_genres (title_id, genre_id) VALUES (?,?)').run(tid, genreIds[(i + 1) % genreIds.length]);
  });

  // Episodes for the two series
  const seriesIds = [titleIds[0], titleIds[1], titleIds[6]];
  seriesIds.forEach((tid, si) => {
    for (let s = 1; s <= 2; s++) {
      for (let e = 1; e <= 4; e++) {
        db.prepare(
          'INSERT INTO episodes (id, title_id, season, episode_number, name, synopsis, duration_seconds, created_at) VALUES (?,?,?,?,?,?,?,?)'
        ).run(
          `ep_${si + 1}_${s}_${e}`, tid, s, e, `Episode ${s}.${e}`,
          `Season ${s}, episode ${e} of the story.`, 2400 + e * 60, ts
        );
      }
    }
  });

  // A media asset + ready renditions for the first published title
  const sourceId = 'asset_0001';
  db.prepare(
    `INSERT INTO media_assets (id, title_id, kind, storage_key, original_name, mime_type, bytes, checksum, status, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(sourceId, titleIds[0], 'source', 'sources/orbital-drift/master.mp4', 'orbital-drift.mp4', 'video/mp4', 5242880, 'seeded-checksum', 'ready', users.media_ops, ts, ts);
  ['480p', '720p', '1080p', '2160p'].forEach((res, i) => {
    db.prepare('INSERT INTO renditions (id, asset_id, title_id, resolution, bitrate_kbps, codec, manifest_key, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(`rend_${i + 1}`, sourceId, titleIds[0], res, [800, 2500, 5000, 12000][i], 'h264', `renditions/orbital-drift/${res}/index.m3u8`, 'ready', ts);
  });

  // Active subscription for the demo viewer (standard plan)
  const periodEnd = new Date(Date.now() + 21 * 24 * 3600 * 1000).toISOString();
  db.prepare(
    `INSERT INTO subscriptions (id, user_id, plan_id, status, current_period_start, current_period_end, cancel_at_period_end, provider, provider_ref, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run('sub_0001', users.viewer, 'plan_standard', 'active', ts, periodEnd, 0, 'sandbox', 'sandbox_seed_sub_0001', ts, ts);

  // Device + watch progress + playlist
  db.prepare('INSERT INTO devices (id, user_id, name, fingerprint, last_seen_at, created_at) VALUES (?,?,?,?,?,?)')
    .run('device_0001', users.viewer, 'Living Room TV', 'fp-demo-tv', ts, ts);
  db.prepare('INSERT INTO watch_progress (user_id, title_id, episode_id, position_seconds, duration_seconds, completed, updated_at) VALUES (?,?,?,?,?,?,?)')
    .run(users.viewer, titleIds[0], 'ep_1_1_1', 640, 2460, 0, ts);
  db.prepare('INSERT INTO playlists (id, user_id, name, description, is_public, created_at, updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('playlist_0001', users.viewer, 'Weekend Queue', 'Slow-burn sci-fi and documentaries.', 1, ts, ts);
  db.prepare('INSERT INTO playlist_items (id, playlist_id, title_id, position, added_at) VALUES (?,?,?,?,?)')
    .run('pli_0001', 'playlist_0001', titleIds[2], 0, ts);

  // Synthetic watch history for recommendations
  for (let i = 0; i < 18; i++) {
    const tid = titleIds[i % 8];
    const viewed = new Date(Date.now() - i * 3600 * 1000).toISOString();
    db.prepare(
      'INSERT INTO analytics_events (id, type, user_id, title_id, session_id, metadata, created_at) VALUES (?,?,?,?,?,?,?)'
    ).run(`seed_evt_${i}`, i % 4 === 0 ? 'watch_completed' : 'watch_started', users.viewer, tid, null, '{"seed":true}', viewed);
    db.prepare('INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id, metadata, request_id, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(`seed_audit_${i}`, users.admin, 'catalog.seed', 'title', tid, '{"seed":true}', 'seed', viewed);
  }
}

export { DEMO_PASSWORD };
