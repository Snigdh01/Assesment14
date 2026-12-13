import { Router } from 'express';
import type { Db } from '../db/index.js';
import { ok } from '../lib/http.js';
import { renderMetrics } from '../lib/metrics.js';
import { openApiSpec } from '../openapi.js';
import { nowIso } from '../lib/ids.js';

export const opsRouter = Router();

opsRouter.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'streamsphere-api', time: nowIso() });
});

opsRouter.get('/ready', (req, res) => {
  const db = req.app.locals.db as Db;
  try {
    db.prepare('SELECT 1').get();
    res.status(200).json({ status: 'ready', checks: { database: 'up' } });
  } catch {
    res.status(503).json({ status: 'not-ready', checks: { database: 'down' } });
  }
});

opsRouter.get('/metrics', (req, res) => {
  const db = req.app.locals.db as Db;
  let dbOk = true;
  let activeSessions = 0;
  let queueDepth = 0;
  try {
    db.prepare('SELECT 1').get();
    activeSessions = Number(
      (db.prepare(`SELECT COUNT(*) AS c FROM playback_sessions WHERE status = 'active'`).get() as { c: number }).c
    );
    queueDepth = Number((db.prepare(`SELECT COUNT(*) AS c FROM processing_jobs WHERE status = 'queued'`).get() as { c: number }).c);
  } catch {
    dbOk = false;
  }
  res.setHeader('content-type', 'text/plain; version=0.0.4');
  res.send(renderMetrics({ dbOk, activeSessions, queueDepth }));
});

opsRouter.get('/openapi.json', (_req, res) => {
  res.json(openApiSpec);
});

opsRouter.get('/docs', (_req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.send(`<!doctype html><html><head><meta charset="utf-8"/><title>StreamSphere API</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"/></head>
<body><div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({url:'/api/v1/openapi.json',dom_id:'#swagger-ui',deepLinking:true});</script>
</body></html>`);
});
