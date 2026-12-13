# Operations

## 1. Environments

| Environment | Runtime | Notes |
| --- | --- | --- |
| Local / CI | SQLite adapter + inline job runner | No Docker required; deterministic seeds and fallbacks |
| Staging/production (reference) | PostgreSQL 16, Redis 7, S3-compatible storage, nginx TLS | Compose and migration artifacts included |

Configuration is entirely environment-driven (`apps/api/src/config.ts`,
`.env.example`). The same image runs in every environment; only secrets and
endpoints differ. No secret is committed.

## 2. Deploy with Docker Compose

```bash
cp .env.example .env
# Required replacements:
#   JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, PLAYBACK_SIGNING_SECRET
#   PAYMENT_WEBHOOK_SECRET, POSTGRES_PASSWORD, REDIS_PASSWORD,
#   S3_ACCESS_KEY, S3_SECRET_KEY
mkdir -p deploy/certs
openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
  -keyout deploy/certs/streamsphere.key \
  -out deploy/certs/streamsphere.crt -subj "/CN=localhost"
docker compose up --build -d
docker compose ps
curl -k https://localhost/api/v1/health
curl -k https://localhost/api/v1/ready
```

What the stack provides:

* **nginx** — HTTPS (TLS 1.2/1.3), HTTP→HTTPS redirect, HSTS, CSP-adjacent headers,
  `limit_req` 20 r/s with burst, 26 MiB body cap, reverse proxy to web/API.
* **api** — non-root user, healthcheck, `/data` volume for the demo database,
  `/app/storage` for media, required secrets injected by Compose.
* **media-intelligence** — non-root, healthcheck, no persistence.
* **postgres/redis/minio** — named volumes, healthchecks, credentials from `.env`.
* **web** — Next.js standalone-ish production build, non-root runtime.

### Resource limits for processing workers

The job runner is CPU-bound only at the Python boundary. Reference limits:

```yaml
# add to the api/worker service in production orchestration
deploy:
  resources:
    limits: { cpus: "2.0", memory: 2G }
    reservations: { cpus: "0.5", memory: 512M }
```

Concurrency guidance: at most `2 × CPU cores` simultaneous transcode jobs; the
inline demo processes up to 10 due jobs per tick to bound event-loop latency.
BullMQ workers should set `concurrency: 2` per replica and a lock duration longer
than the media-service timeout (1.5 s) plus upload time.

## 3. Secrets management

* Local: `.env` (git-ignored), placeholders in `.env.example`.
* Production: inject from the platform secret store (AWS Secrets Manager, GCP
  Secret Manager, Vault, or Kubernetes Secrets with encryption at rest). Never
  bake them into images.
* Rotate signing secrets with an overlap window: deploy the new key as
  `*_NEXT`, accept both for verification, re-issue tokens, then remove the old key.
* Database and object-storage credentials are separate from application secrets.

## 4. Monitoring

| Signal | Endpoint / mechanism | Alert threshold (suggested) |
| --- | --- | --- |
| Liveness | `GET /api/v1/health` | 2 consecutive failures → page |
| Readiness | `GET /api/v1/ready` (DB + media service status) | 3 failures → remove from LB |
| Metrics | `GET /api/v1/metrics` (request totals, latency, error counts) | p95 > 500 ms for 5 min |
| Structured logs | JSON lines with `requestId`, `status`, `durationMs` | error rate > 2% |
| Job health | `GET /api/v1/admin/jobs?status=dead` | any `dead` job → ticket |
| Backup | nightly dump + restore drill | drill failure → page |
| Entitlement sweeper | server interval (15 s) logs | missed sweep > 2 min |

The demo metrics registry is in-process; production should scrape Prometheus and
forward logs to the platform aggregator. Add tracing (OpenTelemetry) at the API →
Python boundary first; it is the most likely latency contributor.

## 5. Backup and restore

### PostgreSQL (production procedure)

The scripts below are committed in `database/scripts/`. They produce a
compressed custom-format dump with a SHA-256 manifest and row-count snapshot, and
the restore script verifies the checksum, restores into a clean database, and
compares counts and foreign keys.

```bash
# Nightly backup (run from cron / a scheduled job)
DATABASE_URL="$DATABASE_URL" database/scripts/pg-backup.sh backups/

# Restore + verification drill into an isolated database
DATABASE_URL="$MAINTENANCE_URL" \
  database/scripts/pg-restore.sh backups/streamsphere-<stamp>.dump streamsphere_restore
```

Equivalent manual commands:

```bash
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges \
  --compress=9 --file="backups/streamsphere-$(date -u +%Y%m%dT%H%M%SZ).dump"
sha256sum backups/*.dump > backups/SHA256SUMS

createdb streamsphere_restore
pg_restore --clean --if-exists --no-owner --no-privileges \
  --dbname=postgresql:///streamsphere_restore backups/<file>.dump
psql streamsphere_restore -c "SELECT count(*) FROM users; SELECT count(*) FROM titles;"
```

* Retention: 7 nightly, 4 weekly, 12 monthly; store off-host with encryption.
* RPO 24 h (1 h with WAL archiving), RTO < 30 min for the demo-sized database.
* Run a **quarterly restore drill** into an isolated database and smoke-test login,
  catalog, playback token issuance and a webhook.

### Executed drill (this submission)

`npm run backup:drill` performs a consistent `VACUUM INTO` snapshot, verifies
`PRAGMA integrity_check`, restores into a clean file, compares row counts and a
canonical checksum, checks foreign keys, and runs functional spot checks.

Result on 2026-12-13: **PASS**

```
integrityCheck(backup): ok
integrityCheck(restore): ok
foreignKeyCheck(restore): clean
users 5 -> 5      titles 10 -> 10      episodes 24 -> 24
subscriptions 1 -> 1      audit_log 18 -> 18      analytics_events 18 -> 18
```

Full output: `docs/evidence/backup-restore.txt` and
`docs/evidence/backup-restore.json`.

## 6. Incident runbook (Assessment 15)

### General triage

1. Confirm scope from `/health`, `/ready`, `/metrics` and the error-rate panel.
2. Correlate a failing user action with `requestId` in structured logs.
3. Check recent deploys, config/secret changes, and migration status.
4. Mitigate first (feature flag, retry, scale, failover), then diagnose.
5. Record timeline, root cause, blast radius, detection gap, and follow-ups.
6. Add a regression test before closing.

### Scenario A — Failed transcoding

* **Symptom:** asset stuck in `processing`; job `failed` repeatedly; title cannot
  be published.
* **Checks:** `GET /api/v1/admin/jobs?status=failed`, `last_error`, attempts vs
  max, media-service `/health`, upload checksum.
* **Mitigation:** fix the source/declared MIME, `POST /admin/jobs/:id/retry` (the
  idempotency key prevents duplicate renditions), or process synchronously with
  `POST /admin/jobs/:id/process`.
* **Worked RCA:** *a 0-byte fixture was uploaded, the job failed validation, and
  after three attempts moved to `dead`. Root cause: client-side size was trusted
  before the server-side size check was added. Fix: server verifies actual bytes
  and magic bytes at finalize; regression test
  `media.test.ts > rejects unsigned, oversized and content-type-spoofed uploads`.*

### Scenario B — Playback interruption

* **Symptom:** viewers report "Playback session expired" mid-stream.
* **Checks:** session heartbeat age (>120 s stale), `expires_at`, sweeper logs,
  clock skew, CDN token TTL.
* **Mitigation:** resume creates a new session if the device/title pair has no
  active one; the player re-authorizes automatically. If widespread, roll back
  the TTL change.
* **Worked RCA:** *a load test paused heartbeats while a background tab was
  throttled; sessions expired after 4 h. Root cause: heartbeat interval assumed a
  foreground tab. Fix: client heartbeats on visibility change and before resume;
  the server treats stale sessions as expired rather than silently extending.*

### Scenario C — Entitlement mismatch

* **Symptom:** an active subscriber is denied, or an expired subscriber can play.
* **Checks:** `GET /support/subscriptions/:userId` (support/admin), payment event
  log, `current_period_end` vs server clock, provider ref, sweeper last run.
* **Mitigation:** replay the idempotent webhook with the original event id to
  reconcile state; never hand-edit a subscription without an audit entry.
* **Worked RCA:** *a webhook arrived with `periodEnd` in the past due to a sandbox
  clock bug, so the subscription was immediately expired. Root cause: trusting a
  provider timestamp without sanity bounds. Fix: clamp future/past bounds and log
  the applied period; regression test covers lapsed vs active period handling.*

### Scenario D — High CDN/API latency

* **Symptom:** p95 manifest latency > 1 s; client rebuffering.
* **Checks:** `/metrics` p95, per-route timing, database slow queries,
  media-service timeout rate, cache hit ratio, CDN origin latency.
* **Mitigation:** increase edge TTL within the token lifetime, add a read replica,
  enable per-title caching, shed load at nginx.
* **Worked RCA:** *recommendation calls blocked home rendering when FastAPI was
  slow. Root cause: synchronous call on the critical path without a tight timeout.
  Fix: 1.5–2 s timeout + deterministic local fallback + UI strategy label; the
  home page now renders even when the Python service is down.*

### Scenario E — Media storage outage

* **Symptom:** uploads fail; existing playback unaffected or degraded depending on
  edge caching.
* **Checks:** MinIO/S3 health, credentials, bucket policy, disk capacity, 5xx from
  the storage adapter.
* **Mitigation:** fail uploads closed with a clear `503 STORAGE_UNAVAILABLE`, keep
  playback served from edge cache, retry uploads later with the same idempotency
  key; do not mark assets `ready` until the checksum is verified.
* **Worked RCA:** *expired access keys caused upload 403s. Root cause: static
  credentials without rotation. Fix: short-lived credentials via instance role,
  healthcheck on the storage adapter, and a runbook step to verify credentials
  before declaring an outage.*

## 7. Graceful shutdown and readiness

* `SIGTERM` stops the HTTP server, closes the DB handle and exits within 10 s.
* The sweeper and worker tick are `unref`'d so they do not hold the process open.
* Readiness reflects DB reachability and media-service availability; liveness only
  reflects the process. This prevents restart storms when a dependency is down.

## 8. Release procedure

1. Branch from `main`, open a PR (CI required).
2. Review checklist: schema/migration, entitlement logic, secret handling, tests,
   docs, rollback plan.
3. Tag `vX.Y.Z`, update `CHANGELOG.md`.
4. Deploy to staging, run the smoke script (login → catalog → subscribe → session →
   token → progress → cancel).
5. Promote the same image digest to production; watch error rate and p95 for
   30 minutes.
6. Roll back by redeploying the previous digest; migrations are forward-only, so
   prefer a compensating migration over a destructive rollback.
