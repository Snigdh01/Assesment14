# StreamSphere API

Express 4 + TypeScript REST API and the authoritative owner of StreamSphere
business data. PostgreSQL is the production system of record
(`../../database/migrations`); the local/CI runtime uses a SQLite adapter so the
assessment runs without Docker or PostgreSQL installed.

## Run

```bash
npm install
npm run dev            # tsx watch src/server.ts, http://localhost:4000/api/v1
npm run seed           # reset/seed the demo database
npm run build && npm start
```

Environment variables are documented in `../../.env.example`. In development the
API auto-creates the schema and seeds an empty database on boot.

Demo accounts (password `StreamSphere@2026`):

| Role | Email |
| --- | --- |
| viewer | `viewer@streamsphere.dev` |
| content_editor | `editor@streamsphere.dev` |
| media_ops | `mediaops@streamsphere.dev` |
| subscription_support | `support@streamsphere.dev` |
| admin | `admin@streamsphere.dev` |

## Scripts

| Script | Purpose |
| --- | --- |
| `dev` | Watch-mode server |
| `build` / `start` | Compile to `dist/` and run |
| `seed` | Seed synthetic catalogue, plans, subscription, history |
| `test` / `test:watch` | Vitest + Supertest suites |
| `coverage` | V8 coverage into `coverage/` |
| `typecheck` | `tsc --noEmit` |
| `worker` | Background tick that processes due jobs |
| `backup:drill` | Snapshot, integrity check, restore and verify |

## Structure

```
src/
  app.ts        middleware, routers, 404/error handling
  server.ts     boot, seed-if-empty, sweeper, graceful shutdown
  worker.ts     due-job runner
  config.ts     env config with safe (labelled) dev defaults
  middleware/   authenticate, requireRole
  lib/          http envelope, errors, ids, tokens, logger, metrics
  db/           adapter, mirror DDL, synthetic seed
  services/     auth, catalog, subscription, playback, media, jobs,
                playlists, progress, analytics
  routes/       auth, catalog, playback, media, playlists, subscriptions,
                admin, ops
  openapi.ts    OpenAPI 3.0 document
  tests/        7 Supertest suites (45 tests)
```

## Design decisions

* **Response contract.** `{ data, meta? }` and
  `{ error: { code, message }, requestId }`; versioned under `/api/v1`.
* **Auth.** 15-minute HS256 access JWT; 30-day refresh token stored as SHA-256,
  rotated per use, family-revoked on replay. RBAC middleware plus resource-level
  ownership checks.
* **Playback.** A session is opened only after entitlement and device-limit
  checks. A 120-second token is signed, stored hashed, and revalidated (token,
  session, subscription, title tier) on every stream request. Cancellation and
  the expiry sweeper revoke sessions and tokens immediately.
* **Jobs.** Unique `type:assetId` idempotency key, exponential backoff, attempt
  cap, `dead` state, explicit retry endpoint, deterministic fallback when the
  FastAPI service times out.
* **Transactions.** `BEGIN IMMEDIATE` for multi-write invariants (session start,
  upload finalize, billing, playlists).
* **Validation.** Zod on every body/query; errors map to stable codes and never
  leak stack traces, SQL or secrets.

## Tests

45 tests across auth, catalog, playback, media, subscriptions, playlists and
security. Notable failure paths: refresh-token replay, expired-subscriber link
replay, device limit, tampered playback token, spoofed upload, duplicate job,
dead-letter retry, webhook tampering, malformed JSON, and cross-user playlist
access. See `../../docs/test-plan.md` and `../../docs/evidence/api-tests.txt`.

```bash
npm test
```
