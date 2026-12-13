# Architecture

## Goals

1. Enforce subscription entitlements **server-side** on every playback decision.
2. Keep media processing retry-safe and idempotent.
3. Give each service a small, explicit responsibility with one owner per entity.
4. Remain runnable on a laptop without Docker while shipping production-shaped
   container and PostgreSQL artifacts.

## Context and containers

```mermaid
flowchart TB
  subgraph Client
    Web[Next.js 15 App Router<br/>React 19 + Tailwind + TanStack Query]
  end

  subgraph Platform
    API[Express 4 business API<br/>TypeScript, Zod, JWT, RBAC]
    Worker[Job runner / worker tick<br/>inline or BullMQ-compatible]
    PY[FastAPI media intelligence<br/>Pydantic + Pillow]
    DB[(PostgreSQL 16<br/>system of record)]
    Cache[(Redis 7<br/>cache + queue backend)]
    Store[(S3/MinIO object storage)]
    Edge[nginx TLS reverse proxy<br/>rate limit + security headers]
  end

  subgraph External sandboxes
    Pay[Payment sandbox<br/>signed webhooks]
    CDN[CDN origin<br/>signed short-lived URLs]
  end

  Web -->|HTTPS JSON| Edge --> API
  API --> DB
  API --> Cache
  API --> Store
  API -->|HTTP, 1.5s timeout, fallback| PY
  Worker --> PY
  Worker --> DB
  Pay -->|HMAC webhook| API
  Edge -->|manifest request revalidates token| CDN
  CDN -->|session + entitlement check| API
```

### Runtime responsibilities

| Component | Owns | Does not own |
| --- | --- | --- |
| `apps/web` | Presentation, client cache, accessibility | Any authorization decision |
| `apps/api` | Catalog, metadata, assets, jobs, subscriptions, entitlements, sessions, progress, playlists, audit, analytics | Transcode execution, recommendation scoring |
| `services/media-intelligence` | Deterministic inspection, ladder planning, thumbnail rendering, ranking, summary stats | Persistent business records |
| PostgreSQL | Authoritative relational state, constraints, partial indexes | Application logic |
| Redis | Optional cache/queue acceleration | System of record |
| Object storage | Encoded media and thumbnails | Metadata |

The API is the only writer of business state. The Python service is stateless and
horizontally scalable; every response is derived from its request payload. That
keeps the bounded context honest and avoids duplicating authoritative data.

## API module structure

```
src/
  app.ts                  middleware chain, routers, 404/error handlers
  server.ts               boot, seed-if-empty, expiry sweeper, graceful shutdown
  worker.ts               background tick for due jobs
  config.ts               env-driven config with safe dev defaults
  middleware/auth.ts      authenticate, requireRole
  lib/                    errors, ids, http envelope, tokens, logger, metrics
  db/                     SQLite adapter, mirror DDL, synthetic seed
  services/               auth, catalog, subscription, playback, media, jobs,
                          playlists, progress, analytics
  routes/                 auth, catalog, playback, media, playlists,
                          subscriptions, admin, ops
  openapi.ts              OpenAPI 3.0 document served at /docs
  tests/                  7 Supertest suites
```

**Layering rule:** routes validate and translate HTTP; services own business
rules and transactions; the db module owns SQL. Routes never reach into tables
for business decisions except narrowly-scoped read queries in admin/ops routes.

## Request lifecycle

1. `requestId` middleware assigns/propagates an id and sets security headers.
2. CORS allow-list, Helmet, JSON body parsing (raw body retained for webhook HMAC).
3. Rate limiting on auth-sensitive paths.
4. Router-level `authenticate` verifies the access JWT and loads the user.
5. `requireRole` performs coarse RBAC; services perform resource-level checks.
6. Zod parses the body/query; errors map to stable codes.
7. The service runs inside an immediate transaction when multiple writes must
   commit together (session start, upload finalize, billing events).
8. `ok()` wraps `{ data, meta }`; `errorHandler` returns
   `{ error: { code, message }, requestId }` and never a stack trace.

## Data ownership and consistency

* **Transactions.** Subscription webhook processing, playback-session creation,
  upload finalization and playlist mutations use write transactions. SQLite uses
  `BEGIN IMMEDIATE`; PostgreSQL uses `READ COMMITTED` plus row locks/partial unique
  indexes.
* **Uniqueness as a concurrency control.** One active subscription per user is
  enforced by a partial unique index. One job per `(type, asset)` is enforced by a
  unique idempotency key. Playback tokens are unique by hash.
* **Idempotency.** Webhooks dedupe on `payment_events.provider_event_id`; upload
  finalize returns `idempotent: true` for a repeat; job retries reuse the same key.
* **Clock discipline.** All timestamps are UTC ISO-8601. Expiry decisions compare
  server time, never client time.

## Trade-offs

| Decision | Why | Cost |
| --- | --- | --- |
| SQLite runtime adapter, PostgreSQL canonical DDL | Assessment must run without Docker/Postgres installed | No real PG execution here; recorded as a limitation |
| Inline job runner with deterministic media fallback | Reproducible CI without ffmpeg/Redis | Not a real transcode; BullMQ wiring is documented, not exercised |
| Stateless FastAPI scoring | Simple scaling and deterministic tests | No model persistence or offline training |
| Manual SQL instead of an ORM | Full control over indexes, partial constraints, and explainable queries | More SQL to maintain |
| Short-lived opaque playback tokens | Revocable immediately, unlike long-lived signed CDN cookies | Extra API hop per manifest refresh |
