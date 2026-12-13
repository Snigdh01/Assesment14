# Assessment coverage matrix

All 15 mandatory assessments from the Project 14 brief. Each row links the
requirement to the implementation, the automated tests, and the captured evidence.

Legend: **Complete** = implemented and tested here. **Simulated** = implemented
with a sandbox adapter, clearly labelled. **Documented** = artifact provided but
not executable in this environment.

| # | Assessment | Implementation | Tests / evidence | Status |
| --- | --- | --- | --- | --- |
| 01 | Streaming frontend | `apps/web/src/app`: home, browse/search, title detail, sandbox player, playlists, account/subscription, studio (overview, catalogue, jobs, audit). Tailwind dark UI, responsive, accessible labels, skip link, focus rings. | `web-tests.txt` (15), `web-build.txt` (13 routes), typecheck | Complete |
| 02 | Streaming backend APIs | `apps/api/src/routes` + `services`: catalog, metadata, assets, upload, processing, playback auth, subscriptions, playlists, progress, analytics. `{data,meta}` / `{error,requestId}` envelopes. | 45 API tests, OpenAPI, Postman | Complete |
| 03 | Media database | `database/migrations/001_init.sql` (canonical PG) and `apps/api/src/db/schema.ts` (mirror): content, assets, renditions, jobs, subscriptions, devices, sessions, tokens, progress, playlists, audit, analytics, outbox. Partial unique index, checks, FKs, indexes. | `docs/er-diagram.md`, backup drill | Complete (PG not executed — see limitations) |
| 04 | Streaming security | Entitlement checks, 120 s session-bound playback tokens (hash at rest), server revalidation, device/session limits, refresh rotation + family revocation, RBAC, Zod validation, Helmet/CORS, HMAC webhooks, upload sniffing. | `security.test.ts`, `playback.test.ts`, `docs/security.md`, `api-tests.txt` | Complete |
| 05 | Python media processing | `services/media-intelligence`: `/media/inspect`, `/transcode/plan`, `/thumbnail` (real PNG via Pillow), file validation, rendition ladder, deterministic metadata. Orchestration via `jobService`. | `test_service.py` (13), benchmark, `python-tests.txt` | Complete (transcode simulated) |
| 06 | FastAPI recommendations | `/recommendations` with genre-affinity scoring, completion weighting, freshness, cold-start popularity, watched-title exclusion, deterministic fallback when all watched. `/analytics/summary` computes rates. API falls back locally when service is offline. | pytest ranking/analytics/perf tests; `catalog.test.ts` offline fallback | Complete |
| 07 | Playback session engine | Session create/list/heartbeat/end/token, device limit from plan `max_streams`, same-device idempotent reuse, stale heartbeat expiry, 4 h TTL, token revocation, progress upsert + completion, history, continue-watching rail. | `playback.test.ts` (7), `subscriptions.test.ts` immediate-cancel revocation | Complete |
| 08 | Media integrations | Local/S3-compatible storage abstraction + signed upload URLs, CDN base URL builder, sandbox payment provider with signed webhook, media-service HTTP client with timeout + deterministic fallback, outbox table, audit. Email/notifications not wired (stated). | `media.test.ts`, `subscriptions.test.ts`, `docs/data-flow.md` | Mostly complete; email partial |
| 09 | Docker media infrastructure | `apps/api/Dockerfile`, `apps/web/Dockerfile`, `services/media-intelligence/Dockerfile` (multi-stage, non-root, healthchecks), `docker-compose.yml` with PostgreSQL 16, Redis 7, MinIO, nginx TLS, volumes, dependencies. | Dockerfiles committed; builds not executed here (Docker unavailable) | Documented / not run |
| 10 | Git media workflow | Versioned DDL + `schema_versions`, forward-only migration policy, PR template, review checklist, `CHANGELOG.md`, release procedure, CODEOWNERS, security review notes. | `docs/git-workflow.md`, `.github/pull_request_template.md`, `CHANGELOG.md` | Complete (repo history is the submission) |
| 11 | Streaming CI/CD | `.github/workflows/ci.yml`: API typecheck+tests+coverage, web typecheck+tests+build, pytest+benchmark, Docker image builds, artifact uploads, concurrency, least-privilege token. | Workflow file; local equivalents executed and captured | Complete (not run on GitHub here) |
| 12 | Streaming testing | 45 API + 15 web + 13 Python = 73 tests covering expired subscription, token replay, concurrent devices, failed upload, duplicate job, progress sync, permissions, webhook tampering, malformed JSON. | All evidence files in `docs/evidence/` | Complete |
| 13 | Streaming API documentation | OpenAPI 3.0 in `src/openapi.ts` served at `/api/v1/docs` and `/openapi.json`; category/upload/processing/playback/subscription/playlist/history documented; Postman collection with pre-request/test scripts. | Swagger UI, `postman/StreamSphere.postman_collection.json`, `docs/api.md` | Complete |
| 14 | Streaming deployment | Compose + nginx HTTPS (TLS 1.2/1.3, HSTS, headers, rate limit), secret injection policy, health/readiness/metrics, backup/restore procedure and drill, worker resource limits, graceful shutdown. | `docs/operations.md`, `backup-restore.txt`, `deploy/nginx/nginx.conf` | Complete as reference; no live cloud URL |
| 15 | Streaming incident simulation | Runbook for failed transcode, playback interruption, entitlement mismatch, CDN/API latency, storage outage, with five worked RCAs and regression tests. | `docs/operations.md` §6, `media.test.ts`, `playback.test.ts` | Complete |

## Capstone challenge

> *Expired subscribers must not access protected content by replaying old playback
> links. Playback authorization must be checked server-side and media processing
> jobs must be retry-safe.*

| Requirement | Where enforced | Where proven |
| --- | --- | --- |
| Server-side playback authorization | `playbackService.issueToken` + `authorizeStream` | `playback.test.ts` success/deny cases |
| No replay after expiry | Every stream request re-checks token hash, expiry/revocation, session status, subscription status, title tier | `blocks an expired subscriber from replaying an old signed playback URL` |
| Immediate revocation on cancellation | `cancelSubscription(..., immediate)` revokes sessions/tokens | `revokes live playback immediately on an immediate cancellation` |
| Sweeper handles natural lapse | `expireLapsedSubscriptions` revokes sessions and tokens | subscriptions suite + server boot/tick |
| Retry-safe media jobs | Unique `idempotency_key`, exponential backoff, attempt cap, `dead` + explicit retry | `handles duplicate processing jobs…`, `moves a failing job to the dead-letter state…` |
| Retry-safe payments | `payment_events.provider_event_id UNIQUE` | `creates a sandbox checkout… through an idempotent webhook` |

## Non-functional requirements

| Requirement | Evidence |
| --- | --- |
| TypeScript strictness | `api-typecheck.txt`, `web-typecheck.txt` |
| Consistent envelopes and request ids | `lib/http.ts`, `lib/errors.ts`, tests |
| Validation at the server | Zod schemas in every route; Pydantic in Python |
| Pagination/filtering/versioning | `/api/v1`, `?page&limit&q&genre&kind&sort`, meta totals |
| Structured logs | JSON logger with request id, duration, status |
| Health/readiness metrics | `/health`, `/ready`, `/metrics`, tests |
| Graceful shutdown | `server.ts` SIGTERM/SIGINT handling |
| No secrets/PII | `.env.example`, synthetic seed, responsible-use notes |
| Documentation | README, architecture, ER, data flow, security, ops, test plan, limitations |
