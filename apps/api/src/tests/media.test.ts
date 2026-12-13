import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { setup, login, auth } from './helpers.js';

function fakeMp4(bytes = 2048): Buffer {
  const buffer = Buffer.alloc(bytes, 0);
  buffer.write('ftyp', 4, 'ascii');
  buffer.write('isom', 8, 'ascii');
  return buffer;
}

async function initUpload(app: Parameters<typeof login>[0], token: string, bytes = 2048, mimeType = 'video/mp4') {
  return request(app)
    .post('/api/v1/media/uploads')
    .set(auth(token))
    .send({ titleId: 'title_004', fileName: 'deep-blue.mp4', mimeType, bytes });
}

describe('Media uploads, processing jobs and idempotency', () => {
  it('rejects upload initialization from viewers and unsupported formats', async () => {
    const { app } = setup();
    const viewer = await login(app, 'viewer');
    const denied = await initUpload(app, viewer.tokens.accessToken);
    expect(denied.status).toBe(403);

    const ops = await login(app, 'media_ops');
    const badType = await request(app)
      .post('/api/v1/media/uploads')
      .set(auth(ops.tokens.accessToken))
      .send({ titleId: 'title_004', fileName: 'evil.exe', mimeType: 'application/x-msdownload', bytes: 2048 });
    expect(badType.status).toBe(400);
  });

  it('completes a signed upload, validates content and queues jobs', async () => {
    const { app } = setup();
    const ops = await login(app, 'media_ops');
    const init = await initUpload(app, ops.tokens.accessToken);
    expect(init.status).toBe(201);
    const { assetId, uploadUrl } = init.body.data;

    const uploadPath = uploadUrl.replace('http://localhost:4000', '');
    const uploaded = await request(app)
      .put(uploadPath)
      .set('content-type', 'video/mp4')
      .send(fakeMp4());
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.data.jobs).toHaveLength(2);
    expect(uploaded.body.data.asset.status).toBe('uploaded');

    // Retry of the same upload returns the existing asset instead of duplicating jobs.
    const retry = await request(app).put(uploadPath).set('content-type', 'video/mp4').send(fakeMp4());
    expect(retry.status).toBe(200);
    expect(retry.body.data.idempotent).toBe(true);
    expect(retry.body.data.jobs).toHaveLength(2);

    const drain = await request(app).post('/api/v1/admin/jobs/run').set(auth(ops.tokens.accessToken)).send({ limit: 10 });
    expect(drain.status).toBe(200);

    const asset = await request(app).get(`/api/v1/media/assets/${assetId}`).set(auth(ops.tokens.accessToken));
    expect(asset.body.data.asset.status).toBe('ready');
    expect(asset.body.data.renditions).toHaveLength(3);
    expect(asset.body.data.jobs.every((j: { status: string }) => j.status === 'succeeded')).toBe(true);
  });

  it('rejects unsigned, oversized and content-type-spoofed uploads', async () => {
    const { app } = setup();
    const ops = await login(app, 'media_ops');
    const init = await initUpload(app, ops.tokens.accessToken);
    const { assetId, uploadUrl } = init.body.data;
    const uploadPath = uploadUrl.replace('http://localhost:4000', '');

    const unsigned = uploadPath.split('?')[0];
    const noSignature = await request(app).put(unsigned).set('content-type', 'video/mp4').send(fakeMp4());
    expect(noSignature.status).toBe(403);

    const wrongSize = await request(app).put(uploadPath).set('content-type', 'video/mp4').send(fakeMp4(64));
    expect(wrongSize.status).toBe(400);

    const junk = Buffer.from('this is definitely not a video file at all');
    const spoofInit = await request(app)
      .post('/api/v1/media/uploads')
      .set(auth(ops.tokens.accessToken))
      .send({ titleId: 'title_004', fileName: 'spoof.mp4', mimeType: 'video/mp4', bytes: junk.length });
    const spoofed = await request(app)
      .put(spoofInit.body.data.uploadUrl.replace('http://localhost:4000', ''))
      .set('content-type', 'video/mp4')
      .send(junk);
    expect(spoofed.status).toBe(400);
    expect(spoofed.body.error.message).toMatch(/not a recognised/i);

    const asset = await request(app).get(`/api/v1/media/assets/${assetId}`).set(auth(ops.tokens.accessToken));
    expect(asset.body.data.asset.status).toBe('uploading');
  });

  it('handles duplicate processing jobs without duplicating renditions', async () => {
    const { app, db } = setup();
    const ops = await login(app, 'media_ops');
    const init = await initUpload(app, ops.tokens.accessToken);
    const uploadPath = init.body.data.uploadUrl.replace('http://localhost:4000', '');
    await request(app).put(uploadPath).set('content-type', 'video/mp4').send(fakeMp4());

    const jobs = db.prepare(`SELECT id, type FROM processing_jobs WHERE asset_id = ?`).all(init.body.data.assetId) as Array<{ id: string; type: string }>;
    const transcode = jobs.find((j) => j.type === 'transcode')!;
    await request(app).post(`/api/v1/admin/jobs/${transcode.id}/process`).set(auth(ops.tokens.accessToken));
    await request(app).post(`/api/v1/admin/jobs/${transcode.id}/process`).set(auth(ops.tokens.accessToken));

    const asset = await request(app).get(`/api/v1/media/assets/${init.body.data.assetId}`).set(auth(ops.tokens.accessToken));
    expect(asset.body.data.renditions).toHaveLength(3);

    const duplicateCreate = db.prepare('SELECT COUNT(*) AS c FROM processing_jobs WHERE asset_id = ?').get(init.body.data.assetId) as { c: number };
    expect(Number(duplicateCreate.c)).toBe(2);
  });

  it('moves a failing job to the dead-letter state and supports a controlled retry', async () => {
    const { app, db } = setup();
    const ops = await login(app, 'media_ops');

    db.prepare(
      `INSERT INTO processing_jobs (id, asset_id, type, status, attempts, max_attempts, idempotency_key, payload, next_attempt_at, created_at, updated_at)
       VALUES ('job_incident', 'asset_0001', 'transcode', 'queued', 0, 2, 'transcode:asset_0001:incident', '{"simulateFailure":true}', ?, ?, ?)`
    ).run(new Date().toISOString(), new Date().toISOString(), new Date().toISOString());

    await request(app).post('/api/v1/admin/jobs/job_incident/process').set(auth(ops.tokens.accessToken));
    await request(app).post('/api/v1/admin/jobs/job_incident/process').set(auth(ops.tokens.accessToken));

    const dead = db.prepare(`SELECT status, attempts, last_error FROM processing_jobs WHERE id = 'job_incident'`).get() as {
      status: string; attempts: number; last_error: string;
    };
    expect(dead.status).toBe('dead');
    expect(dead.attempts).toBe(2);
    expect(dead.last_error).toMatch(/Injected transcode failure/);

    const retry = await request(app).post('/api/v1/admin/jobs/job_incident/retry').set(auth(ops.tokens.accessToken));
    expect(retry.status).toBe(200);
    const queued = db.prepare(`SELECT status, max_attempts FROM processing_jobs WHERE id = 'job_incident'`).get() as { status: string; max_attempts: number };
    expect(queued.status).toBe('queued');
    expect(queued.max_attempts).toBeGreaterThan(2);

    const conflict = await request(app).post('/api/v1/admin/jobs/job_incident/retry').set(auth(ops.tokens.accessToken));
    expect(conflict.status).toBe(409);
  });

  it('does not expose processing jobs to unauthorized roles', async () => {
    const { app } = setup();
    const editor = await login(app, 'content_editor');
    const response = await request(app).get('/api/v1/admin/jobs').set(auth(editor.tokens.accessToken));
    expect(response.status).toBe(403);
  });
});
