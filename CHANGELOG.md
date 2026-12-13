# Changelog

All notable changes to StreamSphere. Format based on Keep a Changelog; semantic
versioning for the API and application.

## [Unreleased]

### Added
- Assessment documentation: coverage matrix, architecture, ER model, data flows,
  security model, operations runbook, test plan, limitations.

## [1.0.0] — 2026-12-13

### Added
- Next.js 15 App Router storefront: home rails, browse/search with filters and
  pagination, title detail, sandbox player, watch progress, playlists, account and
  subscription management, accessible layout and responsive design.
- Studio: analytics overview, catalogue list with create/publish/archive, media
  job queue with retry and drain, audit log (admin), role gating.
- Express REST API under `/api/v1` with catalog, metadata, media assets, uploads,
  processing jobs, playback sessions/tokens, progress, playlists, subscriptions,
  entitlements, support lookup, analytics and audit.
- JWT auth with short-lived access tokens, hashed rotating refresh tokens, family
  revocation on replay, logout and RBAC for five roles.
- Server-side playback authorization with 120 s session-bound signed tokens,
  per-request revalidation, device limits, session expiry and immediate revocation
  on cancellation.
- Retry-safe media jobs: unique idempotency keys, exponential backoff, attempt cap,
  dead-letter state and controlled retry.
- Idempotent HMAC-verified sandbox payment webhooks; one active subscription per
  user via partial unique index.
- FastAPI media intelligence: validation/inspection, transcode ladder planning,
  real PNG thumbnail generation, recommendation ranking with cold-start fallback,
  analytics summary, pytest suite and benchmark.
- OpenAPI 3.0 document, Swagger UI, Postman collection.
- Dockerfiles and Compose stack (PostgreSQL 16, Redis 7, MinIO, nginx TLS),
  migration DDL, healthchecks, non-root containers.
- GitHub Actions CI: typecheck, API/web/Python tests, coverage artifact, Next.js
  production build, container builds.
- Backup/restore drill with checksum, integrity, foreign-key and functional
  verification; evidence captured.

### Security
- Zod/Pydantic validation on all untrusted input, Helmet, CORS allow-list, auth
  rate limiting, upload magic-byte and checksum checks, safe error envelopes,
  structured redacted logs.

### Known issues
- Runtime uses the SQLite demo adapter; PostgreSQL DDL is not executed in this
  environment.
- Transcoding, CDN and payments are sandbox simulations.
- Playwright specs require browser installation and were not executed here.
