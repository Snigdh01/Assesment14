import type { Db } from '../db/index.js';
import { config } from '../config.js';
import { errors } from '../lib/errors.js';
import { nowIso, uuid } from '../lib/ids.js';
import { logger } from '../lib/logger.js';

const FALLBACK_RENDITIONS = [
  { resolution: '480p', bitrateKbps: 800 },
  { resolution: '720p', bitrateKbps: 2500 },
  { resolution: '1080p', bitrateKbps: 5000 }
];

interface JobRow {
  id: string;
  asset_id: string;
  type: 'transcode' | 'thumbnail' | 'metadata';
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'dead';
  attempts: number;
  max_attempts: number;
  idempotency_key: string;
  payload: string;
  last_error: string | null;
  next_attempt_at: string | null;
  created_at: string;
  updated_at: string;
  locked_at: string | null;
}

/** Create a job at most once per (asset, type) thanks to the unique idempotency key. */
export function createJob(db: Db, assetId: string, type: JobRow['type'], payload: Record<string, unknown> = {}) {
  const key = `${type}:${assetId}`;
  const existing = db.prepare('SELECT * FROM processing_jobs WHERE idempotency_key = ?').get(key) as JobRow | undefined;
  if (existing) return serializeJob(existing);
  const id = uuid();
  const now = nowIso();
  db.prepare(
    `INSERT INTO processing_jobs (id, asset_id, type, status, attempts, max_attempts, idempotency_key, payload, last_error, next_attempt_at, locked_at, created_at, updated_at)
     VALUES (?,?,?, 'queued', 0, 3, ?, ?, NULL, ?, NULL, ?, ?)`
  ).run(id, assetId, type, key, JSON.stringify(payload), now, now, now);
  return serializeJob(db.prepare('SELECT * FROM processing_jobs WHERE id = ?').get(id) as unknown as JobRow);
}

export function serializeJob(job: JobRow) {
  return {
    id: job.id,
    assetId: job.asset_id,
    type: job.type,
    status: job.status,
    attempts: job.attempts,
    maxAttempts: job.max_attempts,
    lastError: job.last_error,
    nextAttemptAt: job.next_attempt_at,
    createdAt: job.created_at,
    updatedAt: job.updated_at
  };
}

export function listJobs(db: Db, filters: { status?: string; limit?: number } = {}) {
  const limit = Math.min(100, filters.limit ?? 30);
  const rows = filters.status
    ? (db.prepare('SELECT * FROM processing_jobs WHERE status = ? ORDER BY created_at DESC LIMIT ?').all(filters.status, limit) as unknown as JobRow[])
    : (db.prepare('SELECT * FROM processing_jobs ORDER BY created_at DESC LIMIT ?').all(limit) as unknown as JobRow[]);
  return rows.map(serializeJob);
}

export interface MediaServiceResult {
  renditions?: Array<{ resolution: string; bitrateKbps: number; codec?: string }>;
  metadata?: Record<string, unknown>;
  thumbnailKey?: string;
  source: 'python-service' | 'fallback';
}

/** HTTP call to the FastAPI media intelligence service with a hard timeout. */
export async function callMediaService<T>(path: string, body: unknown): Promise<T | null> {
  try {
    const response = await fetch(`${config.mediaServiceUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-source': 'streamsphere-api' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.mediaServiceTimeoutMs)
    });
    if (!response.ok) {
      logger.warn('Media service returned an error', { path, status: response.status });
      return null;
    }
    return (await response.json()) as T;
  } catch (error) {
    logger.warn('Media service unavailable, using deterministic fallback', { path, error: (error as Error).message });
    return null;
  }
}

async function runTranscode(db: Db, job: JobRow): Promise<void> {
  const asset = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(job.asset_id) as
    | { id: string; title_id: string; bytes: number; mime_type: string }
    | undefined;
  if (!asset) throw new Error('Asset no longer exists');

  const result = await callMediaService<{ renditions: Array<{ resolution: string; bitrateKbps: number; codec: string }> }>(
    '/transcode/plan',
    { assetId: asset.id, bytes: asset.bytes, mimeType: asset.mime_type }
  );
  const plan: Array<{ resolution: string; bitrateKbps: number; codec?: string }> = result?.renditions?.length ? result.renditions : FALLBACK_RENDITIONS;

  const now = nowIso();
  // Idempotent: replace the rendition set for this asset rather than appending duplicates.
  db.prepare('DELETE FROM renditions WHERE asset_id = ?').run(asset.id);
  for (const r of plan) {
    db.prepare(
      'INSERT INTO renditions (id, asset_id, title_id, resolution, bitrate_kbps, codec, manifest_key, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)'
    ).run(
      uuid(),
      asset.id,
      asset.title_id,
      r.resolution,
      r.bitrateKbps,
      r.codec ?? 'h264',
      `renditions/${asset.title_id}/${r.resolution}/index.m3u8`,
      'ready',
      now
    );
  }
  db.prepare(`UPDATE media_assets SET status = 'ready', updated_at = ? WHERE id = ?`).run(now, asset.id);
  db.prepare(
    `INSERT INTO analytics_events (id, type, user_id, title_id, session_id, metadata, created_at) VALUES (?, 'transcode_completed', NULL, ?, NULL, ?, ?)`
  ).run(uuid(), asset.title_id, JSON.stringify({ assetId: asset.id, renditions: plan.length, source: result ? 'python' : 'fallback' }), now);
}

async function runMetadata(db: Db, job: JobRow): Promise<void> {
  const asset = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(job.asset_id) as { bytes: number; mime_type: string } | undefined;
  if (!asset) throw new Error('Asset no longer exists');
  const result = await callMediaService<{ metadata: Record<string, unknown> }>('/media/inspect', {
    assetId: job.asset_id,
    bytes: asset.bytes,
    mimeType: asset.mime_type
  });
  db.prepare('UPDATE processing_jobs SET payload = ? WHERE id = ?').run(
    JSON.stringify({ metadata: result?.metadata ?? { container: asset.mime_type, sizeBytes: asset.bytes, source: 'fallback' } }),
    job.id
  );
}

async function runThumbnail(db: Db, job: JobRow): Promise<void> {
  const asset = db.prepare('SELECT title_id FROM media_assets WHERE id = ?').get(job.asset_id) as { title_id: string } | undefined;
  if (!asset) throw new Error('Asset no longer exists');
  const result = await callMediaService<{ thumbnailKey: string }>('/thumbnail', { assetId: job.asset_id, titleId: asset.title_id });
  const key = result?.thumbnailKey ?? `thumbnails/${asset.title_id}/${job.asset_id}.jpg`;
  const existing = db.prepare(`SELECT id FROM media_assets WHERE storage_key = ?`).get(key);
  if (!existing) {
    db.prepare(
      `INSERT INTO media_assets (id, title_id, kind, storage_key, original_name, mime_type, bytes, checksum, status, created_by, created_at, updated_at)
       VALUES (?,?, 'thumbnail', ?, 'thumbnail.jpg', 'image/jpeg', 24576, NULL, 'ready', NULL, ?, ?)`
    ).run(uuid(), asset.title_id, key, nowIso(), nowIso());
  }
}

export async function processJob(db: Db, jobId: string): Promise<{ status: JobRow['status'] }> {
  const claimed = db.prepare(`SELECT * FROM processing_jobs WHERE id = ?`).get(jobId) as JobRow | undefined;
  if (!claimed) throw errors.notFound('Job not found');
  if (claimed.status === 'succeeded') return { status: 'succeeded' };
  if (claimed.status === 'running' && claimed.locked_at && Date.now() - new Date(claimed.locked_at).getTime() < 60000) {
    return { status: 'running' }; // another worker owns it
  }

  const attempts = claimed.attempts + 1;
  db.prepare(`UPDATE processing_jobs SET status = 'running', attempts = ?, locked_at = ?, updated_at = ? WHERE id = ?`)
    .run(attempts, nowIso(), nowIso(), jobId);
  const payload = safeParse(claimed.payload);
  try {
    if (payload.simulateFailure === true) throw new Error('Injected transcode failure for incident simulation');
    if (claimed.type === 'transcode') await runTranscode(db, { ...claimed, attempts });
    else if (claimed.type === 'metadata') await runMetadata(db, { ...claimed, attempts });
    else if (claimed.type === 'thumbnail') await runThumbnail(db, { ...claimed, attempts });
    db.prepare(`UPDATE processing_jobs SET status = 'succeeded', last_error = NULL, next_attempt_at = NULL, locked_at = NULL, updated_at = ? WHERE id = ?`)
      .run(nowIso(), jobId);
  } catch (error) {
    const message = (error as Error).message.slice(0, 500);
    const dead = attempts >= claimed.max_attempts;
    const backoffSeconds = Math.min(300, 10 * 2 ** attempts);
    const next = dead ? null : new Date(Date.now() + backoffSeconds * 1000).toISOString();
    db.prepare(`UPDATE processing_jobs SET status = ?, last_error = ?, next_attempt_at = ?, locked_at = NULL, updated_at = ? WHERE id = ?`)
      .run(dead ? 'dead' : 'queued', message, next, nowIso(), jobId);
    const asset = db.prepare('SELECT title_id FROM media_assets WHERE id = ?').get(claimed.asset_id) as { title_id: string } | undefined;
    if (asset) {
      db.prepare(
        `INSERT INTO analytics_events (id, type, user_id, title_id, session_id, metadata, created_at) VALUES (?, 'transcode_failed', NULL, ?, NULL, ?, ?)`
      ).run(uuid(), asset.title_id, JSON.stringify({ jobId, attempts, error: message }), nowIso());
    }
    logger.warn('Processing job failed', { jobId, attempts, dead, error: message });
    return { status: dead ? 'dead' : 'queued' };
  }
  return { status: 'succeeded' };
}

/** Drain due jobs. Used by the worker loop and by tests/UIs to advance the pipeline. */
export async function runDueJobs(db: Db, limit = 10): Promise<number> {
  const now = nowIso();
  const due = db
    .prepare(
      `SELECT id FROM processing_jobs WHERE status = 'queued' AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at LIMIT ?`
    )
    .all(now, limit) as Array<{ id: string }>;
  for (const job of due) await processJob(db, job.id);
  return due.length;
}

export function retryJob(db: Db, jobId: string, actorId: string) {
  const job = db.prepare('SELECT * FROM processing_jobs WHERE id = ?').get(jobId) as JobRow | undefined;
  if (!job) throw errors.notFound('Job not found');
  if (!['failed', 'dead'].includes(job.status)) throw errors.conflict('Only failed or dead jobs can be retried', 'JOB_NOT_RETRYABLE');
  db.prepare(`UPDATE processing_jobs SET status = 'queued', max_attempts = ?, next_attempt_at = ?, last_error = NULL, updated_at = ? WHERE id = ?`)
    .run(job.attempts + 1, nowIso(), nowIso(), jobId);
  db.prepare('INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id, metadata, request_id, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(uuid(), actorId, 'job.retried', 'processing_job', jobId, JSON.stringify({ attempts: job.attempts }), null, nowIso());
  return { id: jobId, status: 'queued' };
}

function safeParse(value: string): Record<string, unknown> {
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    return {};
  }
}
