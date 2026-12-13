import type { Db } from '../db/index.js';
import { config } from '../config.js';
import { errors } from '../lib/errors.js';
import { hmac, nowIso, sha256, token, uuid } from '../lib/ids.js';
import { signPlaybackToken, verifyPlaybackToken } from '../lib/tokens.js';
import { assertEntitled, evaluateEntitlement, expireLapsedSubscriptions, getSubscription } from './subscriptionService.js';
import { logger } from '../lib/logger.js';

interface SessionRow {
  id: string;
  user_id: string;
  title_id: string;
  episode_id: string | null;
  device_id: string;
  status: 'active' | 'ended' | 'expired' | 'revoked';
  started_at: string;
  last_heartbeat_at: string;
  expires_at: string;
  ip: string | null;
}

const HEARTBEAT_STALE_SECONDS = 120;

export function startSession(
  db: Db,
  userId: string,
  input: { titleId: string; episodeId?: string | null; deviceName?: string; fingerprint?: string; ip?: string; userAgent?: string }
) {
  expireLapsedSubscriptions(db);
  const title = db.prepare('SELECT id, access_tier, status FROM titles WHERE id = ?').get(input.titleId) as
    | { id: string; access_tier: 'free' | 'premium'; status: string }
    | undefined;
  if (!title || title.status !== 'published') throw errors.notFound('Title is not available for playback');
  const entitlement = assertEntitled(db, userId, title.access_tier);

  if (input.episodeId) {
    const episode = db.prepare('SELECT id FROM episodes WHERE id = ? AND title_id = ?').get(input.episodeId, title.id);
    if (!episode) throw errors.badRequest('Episode does not belong to this title');
  }

  const fingerprint = input.fingerprint?.slice(0, 120) || sha256(input.userAgent ?? 'unknown-device').slice(0, 32);
  let device = db.prepare('SELECT * FROM devices WHERE user_id = ? AND fingerprint = ?').get(userId, fingerprint) as
    | { id: string; name: string }
    | undefined;
  const now = nowIso();
  if (!device) {
    const deviceId = uuid();
    db.prepare('INSERT INTO devices (id, user_id, name, fingerprint, last_seen_at, created_at) VALUES (?,?,?,?,?,?)')
      .run(deviceId, userId, input.deviceName?.slice(0, 80) || 'Web browser', fingerprint, now, now);
    device = { id: deviceId, name: input.deviceName ?? 'Web browser' };
  } else {
    db.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?').run(now, device.id);
  }

  // Idempotent resume: the same device reopening the same title reuses its session.
  const existing = db
    .prepare(
      `SELECT * FROM playback_sessions WHERE user_id = ? AND device_id = ? AND title_id = ? AND status = 'active' AND expires_at > ?
       ORDER BY started_at DESC LIMIT 1`
    )
    .get(userId, device.id, title.id, now) as SessionRow | undefined;
  if (existing) {
    return { session: serializeSession(existing), reused: true, entitlement };
  }

  // Expire stale sessions before enforcing the plan's concurrent stream cap.
  const staleLimit = new Date(Date.now() - HEARTBEAT_STALE_SECONDS * 1000).toISOString();
  db.prepare(
    `UPDATE playback_sessions SET status = 'expired', ended_at = ?, end_reason = 'heartbeat_timeout'
     WHERE user_id = ? AND status = 'active' AND (expires_at <= ? OR last_heartbeat_at < ?)`
  ).run(now, userId, now, staleLimit);

  const activeCount = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM playback_sessions WHERE user_id = ? AND status = 'active' AND expires_at > ?`).get(userId, now) as { c: number }).c
  );
  if (entitlement.active && activeCount >= entitlement.maxStreams) {
    throw errors.deviceLimit(`Your plan allows ${entitlement.maxStreams} concurrent stream(s). Stop another stream and try again.`);
  }

  const session: SessionRow = {
    id: uuid(),
    user_id: userId,
    title_id: title.id,
    episode_id: input.episodeId ?? null,
    device_id: device.id,
    status: 'active',
    started_at: now,
    last_heartbeat_at: now,
    expires_at: new Date(Date.now() + config.playbackSessionTtlSeconds * 1000).toISOString(),
    ip: input.ip ?? null
  };
  db.prepare(
    `INSERT INTO playback_sessions (id, user_id, title_id, episode_id, device_id, status, started_at, last_heartbeat_at, expires_at, ip, user_agent, ended_at, end_reason)
     VALUES (?,?,?,?,?,'active',?,?,?,?,?,NULL,NULL)`
  ).run(session.id, userId, session.title_id, session.episode_id, session.device_id, now, now, session.expires_at, session.ip, input.userAgent ?? null);

  db.prepare('INSERT INTO analytics_events (id, type, user_id, title_id, session_id, metadata, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(uuid(), 'playback_started', userId, title.id, session.id, JSON.stringify({ device: device.name }), now);
  logger.info('Playback session started', { sessionId: session.id, userId, titleId: title.id });
  return { session: serializeSession(session), reused: false, entitlement };
}

export function serializeSession(row: SessionRow) {
  return {
    id: row.id,
    titleId: row.title_id,
    episodeId: row.episode_id,
    deviceId: row.device_id,
    status: row.status,
    startedAt: row.started_at,
    lastHeartbeatAt: row.last_heartbeat_at,
    expiresAt: row.expires_at
  };
}

function getOwnedSession(db: Db, userId: string, sessionId: string): SessionRow {
  const session = db.prepare('SELECT * FROM playback_sessions WHERE id = ? AND user_id = ?').get(sessionId, userId) as SessionRow | undefined;
  if (!session) throw errors.notFound('Playback session not found');
  return session;
}

export function heartbeat(db: Db, userId: string, sessionId: string) {
  const session = getOwnedSession(db, userId, sessionId);
  if (session.status !== 'active') throw errors.sessionExpired();
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    db.prepare(`UPDATE playback_sessions SET status = 'expired', ended_at = ?, end_reason = 'session_ttl' WHERE id = ?`).run(nowIso(), session.id);
    throw errors.sessionExpired();
  }
  const now = nowIso();
  db.prepare('UPDATE playback_sessions SET last_heartbeat_at = ? WHERE id = ?').run(now, session.id);
  return { sessionId: session.id, status: 'active', serverTime: now, expiresAt: session.expires_at };
}

export function endSession(db: Db, userId: string, sessionId: string) {
  const session = getOwnedSession(db, userId, sessionId);
  const now = nowIso();
  db.prepare(`UPDATE playback_sessions SET status = 'ended', ended_at = ?, end_reason = 'user_ended' WHERE id = ? AND status = 'active'`).run(now, session.id);
  db.prepare('UPDATE playback_tokens SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL').run(now, session.id);
  return { sessionId: session.id, status: 'ended', endedAt: now };
}

export function listSessions(db: Db, userId: string) {
  const rows = db
    .prepare(
      `SELECT s.*, t.name AS title_name, d.name AS device_name FROM playback_sessions s
       JOIN titles t ON t.id = s.title_id JOIN devices d ON d.id = s.device_id
       WHERE s.user_id = ? ORDER BY s.started_at DESC LIMIT 20`
    )
    .all(userId) as unknown as Array<SessionRow & { title_name: string; device_name: string }>;
  return rows.map((r) => ({ ...serializeSession(r), titleName: r.title_name, deviceName: r.device_name }));
}

/**
 * Issue a short-lived, session-bound playback token. Entitlement is re-checked at
 * issue time and again on every manifest/segment request (see `authorizeStream`).
 */
export function issuePlaybackToken(db: Db, userId: string, sessionId: string) {
  expireLapsedSubscriptions(db);
  const session = getOwnedSession(db, userId, sessionId);
  if (session.status !== 'active') throw errors.sessionExpired();
  if (new Date(session.expires_at).getTime() <= Date.now()) throw errors.sessionExpired();

  const title = db.prepare('SELECT access_tier, max_quality FROM titles WHERE id = ?').get(session.title_id) as
    | { access_tier: 'free' | 'premium'; max_quality: string }
    | undefined;
  if (!title) throw errors.notFound('Title not found');
  const entitlement = assertEntitled(db, userId, title.access_tier);

  const jti = uuid();
  const ttl = Math.max(30, Math.min(config.playbackUrlTtlSeconds, Math.floor((new Date(session.expires_at).getTime() - Date.now()) / 1000)));
  const signed = signPlaybackToken({ sid: session.id, sub: userId, tid: session.title_id, jti, ttl });
  const tokenHash = sha256(signed);
  const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();
  db.prepare('INSERT INTO playback_tokens (id, session_id, token_hash, expires_at, created_at, revoked_at) VALUES (?,?,?,?,?,NULL)')
    .run(jti, session.id, tokenHash, expiresAt, nowIso());

  const rendition = db
    .prepare(`SELECT manifest_key, resolution FROM renditions WHERE title_id = ? AND status = 'ready' ORDER BY bitrate_kbps DESC LIMIT 1`)
    .get(session.title_id) as { manifest_key: string; resolution: string } | undefined;
  const manifestKey = rendition?.manifest_key ?? `renditions/${session.title_id}/original/index.m3u8`;
  const base = `${config.cdnBaseUrl.replace(/\/$/, '')}/${manifestKey}`;

  return {
    token: signed,
    tokenType: 'ShortLivedPlaybackToken',
    expiresIn: ttl,
    expiresAt,
    sessionId: session.id,
    manifestUrl: `${base}?token=${encodeURIComponent(signed)}`,
    // Sandbox CDN endpoint that validates the token server-side on every request.
    streamUrl: `${config.cdnBaseUrl.replace(/\/cdn$/, '')}/api/v1/playback/stream?token=${encodeURIComponent(signed)}`,
    maxQuality: entitlement.maxQuality,
    resolution: rendition?.resolution ?? '1080p',
    entitlement: { planCode: entitlement.planCode, status: entitlement.status, active: entitlement.active }
  };
}

/**
 * Server-side authorization for a CDN/edge request. This is deliberately checked
 * on *every* request, which is what stops an expired subscriber from replaying an
 * old signed playback URL.
 */
export function authorizeStream(db: Db, signedToken: string, opts: { segments?: boolean } = {}) {
  let claims;
  try {
    claims = verifyPlaybackToken(signedToken);
  } catch {
    throw errors.forbidden('Playback token is invalid or expired', 'INVALID_PLAYBACK_TOKEN');
  }
  const tokenRow = db.prepare('SELECT * FROM playback_tokens WHERE id = ? AND token_hash = ?').get(claims.jti, sha256(signedToken)) as
    | { id: string; session_id: string; expires_at: string; revoked_at: string | null }
    | undefined;
  if (!tokenRow || tokenRow.revoked_at) throw errors.forbidden('Playback token has been revoked', 'TOKEN_REVOKED');
  if (new Date(tokenRow.expires_at).getTime() <= Date.now()) throw errors.forbidden('Playback token expired', 'TOKEN_EXPIRED');

  const session = db.prepare('SELECT * FROM playback_sessions WHERE id = ? AND user_id = ?').get(claims.sid, claims.sub) as SessionRow | undefined;
  if (!session || session.status !== 'active') throw errors.sessionExpired();
  if (new Date(session.expires_at).getTime() <= Date.now()) throw errors.sessionExpired();

  // Critical re-check: the subscription must still be valid right now.
  const title = db.prepare('SELECT access_tier, name FROM titles WHERE id = ?').get(session.title_id) as { access_tier: 'free' | 'premium'; name: string };
  const entitlement = evaluateEntitlement(db, session.user_id);
  if (title.access_tier === 'premium' && !entitlement.active) {
    db.prepare(`UPDATE playback_sessions SET status = 'revoked', ended_at = ?, end_reason = 'entitlement_lost' WHERE id = ?`).run(nowIso(), session.id);
    db.prepare('UPDATE playback_tokens SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL').run(nowIso(), session.id);
    throw errors.entitlement();
  }

  // Tokens are scoped to their session; an attacker cannot swap the session id.
  if (session.title_id !== claims.tid) throw errors.forbidden('Token is not valid for this title', 'TOKEN_SCOPE_MISMATCH');

  return { session, title, entitlement, claims };
}

export function manifest(sessionId: string, opts: { signature: string; ttl: number }) {
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:6',
    '#EXT-X-MEDIA-SEQUENCE:0',
    `# StreamSphere sandbox manifest for session ${sessionId}`,
    '#EXTINF:6.0,',
    `seg_0.ts?token=${encodeURIComponent(opts.signature)}`,
    '#EXTINF:6.0,',
    `seg_1.ts?token=${encodeURIComponent(opts.signature)}`,
    '#EXT-X-ENDLIST'
  ];
  return lines.join('\n');
}

export function activeSessionCount(db: Db, userId: string): number {
  return Number(
    (db
      .prepare(`SELECT COUNT(*) AS c FROM playback_sessions WHERE user_id = ? AND status = 'active' AND expires_at > ?`)
      .get(userId, nowIso()) as { c: number }).c
  );
}

export { hmac, token, getSubscription };
