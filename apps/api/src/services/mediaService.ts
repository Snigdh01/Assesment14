import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../db/index.js';
import { config } from '../config.js';
import { errors } from '../lib/errors.js';
import { hmac, nowIso, sha256, token, uuid } from '../lib/ids.js';
import { logger } from '../lib/logger.js';
import { createJob } from './jobService.js';

export const ALLOWED_MIME = ['video/mp4', 'video/webm', 'video/quicktime', 'image/png', 'image/jpeg'] as const;
const EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'image/png': 'png',
  'image/jpeg': 'jpg'
};

function sniff(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') return 'video/mp4';
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return 'video/webm';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(4, 8).toString('ascii') === 'moov' || buffer.subarray(4, 8).toString('ascii') === 'mdat') return 'video/quicktime';
  return null;
}

export function createUpload(
  db: Db,
  actorId: string,
  input: { titleId: string; fileName: string; mimeType: string; bytes: number }
) {
  const title = db.prepare('SELECT id FROM titles WHERE id = ?').get(input.titleId);
  if (!title) throw errors.notFound('Title not found');
  if (!ALLOWED_MIME.includes(input.mimeType as (typeof ALLOWED_MIME)[number])) {
    throw errors.badRequest(`Unsupported media type. Allowed: ${ALLOWED_MIME.join(', ')}`);
  }
  if (input.bytes <= 0 || input.bytes > config.maxUploadBytes) {
    throw errors.badRequest(`File size must be between 1 byte and ${config.maxUploadBytes} bytes`);
  }
  const id = uuid();
  const now = nowIso();
  const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || `upload.${EXT[input.mimeType]}`;
  const storageKey = `sources/${input.titleId}/${id}-${safeName}`;
  db.prepare(
    `INSERT INTO media_assets (id, title_id, kind, storage_key, original_name, mime_type, bytes, checksum, status, created_by, created_at, updated_at)
     VALUES (?,?, 'source', ?, ?, ?, ?, NULL, 'uploading', ?, ?, ?)`
  ).run(id, input.titleId, storageKey, safeName, input.mimeType, input.bytes, actorId, now, now);

  const expires = Math.floor(Date.now() / 1000) + 900;
  const signature = hmac(config.playbackSecret, `${id}:${expires}`);
  return {
    assetId: id,
    uploadUrl: `http://localhost:${config.port}/api/v1/media/uploads/${id}/content?expires=${expires}&signature=${signature}`,
    method: 'PUT',
    maxBytes: config.maxUploadBytes,
    expiresAt: new Date(expires * 1000).toISOString(),
    headers: { 'content-type': input.mimeType, 'x-checksum-sha256': 'optional' }
  };
}

export function verifyUploadSignature(assetId: string, expires: string | undefined, signature: string | undefined): void {
  if (!expires || !signature) throw errors.forbidden('Upload URL signature is missing');
  if (Number(expires) * 1000 < Date.now()) throw errors.forbidden('Upload URL has expired');
  if (hmac(config.playbackSecret, `${assetId}:${expires}`) !== signature) throw errors.forbidden('Upload URL signature is invalid');
}

export function finalizeUpload(
  db: Db,
  actorId: string,
  assetId: string,
  buffer: Buffer,
  meta: { checksum?: string; mimeType?: string }
) {
  const asset = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(assetId) as
    | { id: string; title_id: string; mime_type: string; bytes: number; status: string; storage_key: string; kind: string }
    | undefined;
  if (!asset) throw errors.notFound('Upload not found');
  if (asset.kind !== 'source') throw errors.badRequest('Upload target is not a source asset');

  // Idempotent retry of a completed upload: return the existing asset and jobs.
  if (asset.status === 'uploaded' || asset.status === 'processing' || asset.status === 'ready') {
    const jobs = db.prepare('SELECT id, type, status FROM processing_jobs WHERE asset_id = ?').all(assetId);
    return { asset: serializeAsset(asset), jobs, idempotent: true };
  }
  if (buffer.length === 0) throw errors.badRequest('Upload body is empty');
  if (buffer.length > config.maxUploadBytes) throw errors.badRequest('Upload exceeds the allowed size');
  if (buffer.length !== Number(asset.bytes)) {
    throw errors.badRequest(`Upload size ${buffer.length} does not match the declared size ${asset.bytes}`);
  }
  const sniffed = sniff(buffer);
  if (!sniffed) throw errors.badRequest('File content is not a recognised MP4, WebM, MOV, PNG or JPEG');
  if (sniffed !== asset.mime_type) {
    throw errors.badRequest(`Declared type ${asset.mime_type} does not match detected content ${sniffed}`);
  }
  const checksum = sha256(buffer);
  if (meta.checksum && meta.checksum.toLowerCase() !== checksum) {
    throw errors.badRequest('Checksum mismatch: uploaded file may be corrupted');
  }

  try {
    const dir = join(config.storageDir, 'sources', asset.title_id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(config.storageDir, asset.storage_key), buffer);
  } catch (error) {
    logger.error('Object storage write failed', { assetId, error: (error as Error).message });
    throw errors.unavailable('Object storage is temporarily unavailable; retry the upload');
  }

  const now = nowIso();
  db.prepare(`UPDATE media_assets SET status = 'uploaded', checksum = ?, updated_at = ? WHERE id = ?`).run(checksum, now, assetId);
  const jobs = [createJob(db, assetId, 'metadata'), createJob(db, assetId, 'transcode')];
  logger.info('Upload finalized', { assetId, bytes: buffer.length, actorId });
  return { asset: serializeAsset({ ...asset, status: 'uploaded' }), jobs, checksum, idempotent: false };
}

export function serializeAsset(asset: { id: string; title_id: string; kind: string; mime_type: string; bytes: number; status: string; storage_key: string; checksum?: string | null }) {
  return {
    id: asset.id,
    titleId: asset.title_id,
    kind: asset.kind,
    mimeType: asset.mime_type,
    bytes: Number(asset.bytes),
    status: asset.status,
    storageKey: asset.storage_key,
    checksum: asset.checksum ?? null
  };
}

export function getAsset(db: Db, assetId: string) {
  const asset = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(assetId) as Record<string, unknown> | undefined;
  if (!asset) throw errors.notFound('Asset not found');
  const jobs = db.prepare('SELECT id, type, status, attempts, max_attempts, last_error, created_at, updated_at FROM processing_jobs WHERE asset_id = ?').all(assetId);
  const renditions = db.prepare('SELECT id, resolution, bitrate_kbps, codec, status, manifest_key FROM renditions WHERE asset_id = ? ORDER BY bitrate_kbps').all(assetId);
  return { asset: serializeAsset(asset as never), jobs, renditions };
}

const DEFAULT_RENDITIONS = [
  { resolution: '480p', bitrateKbps: 800 },
  { resolution: '720p', bitrateKbps: 2500 },
  { resolution: '1080p', bitrateKbps: 5000 }
];

export function defaultRenditionPlan() {
  return DEFAULT_RENDITIONS;
}

export function uploadToken() {
  return token(16);
}
