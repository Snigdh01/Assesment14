# Known limitations and production follow-ups

This project is an assessment submission. The brief requires that partial or
mocked implementations are clearly identified. The following are deliberate
constraints, not hidden gaps.

## Runtime and database

1. **SQLite demo adapter, PostgreSQL canonical schema.** PostgreSQL and Docker are
   not installed in the assessment environment, so the running API uses
   `node:sqlite` with a schema mirroring `database/migrations/001_init.sql`.
   The PostgreSQL DDL is not executed by the test suite. Before production:
   implement a `pg` adapter behind the existing `Db` boundary, run migrations in
   CI against a real PostgreSQL service container, and port the partial-index and
   JSONB behaviour.
2. **No ORM.** Queries are hand-written with prepared statements. This is
   justified by the small schema and the need for partial indexes, but it shifts
   migration discipline onto the team.
3. **Single-node writer.** SQLite serialises writes with `BEGIN IMMEDIATE`.
   PostgreSQL would allow higher write concurrency; row-locking tests are not
   included.

## Media pipeline

4. **Transcoding is simulated.** The Python service validates media, produces a
   rendition ladder and generates a real PNG thumbnail, but no bytes are
   transcoded and no HLS segments are produced. `ffmpeg` is unavailable here. The
   job orchestration, retries, idempotency and dead-letter path are real and
   tested.
5. **Shared storage is a local directory by default.** The S3/MinIO adapter is
   configured in Compose but the runtime writes to `STORAGE_DIR`; presigned S3
   uploads are not exercised.
6. **The stream manifest is a sandbox document.** It demonstrates the
   authorization gate; it is not playable DRM-protected video. There is no
   Widevine/FairPlay/PlayReady integration and no key management.
7. **Thumbnails are stylised title cards**, not frames extracted from the source.
   Frame extraction requires ffmpeg.

## Queueing and caching

8. **Inline job runner.** Jobs are processed inside the API process on a timer and
   via an admin endpoint. BullMQ/Redis wiring is described and configured but not
   executed; there is no separate worker container in the demo path. Production
   must move to a real queue with visibility timeouts and distributed locks.
9. **In-process rate limiting.** Counters are per replica. Production needs shared
   Redis counters.
10. **No cache layer in the demo.** TanStack Query caches on the client; the API
    queries the database on every request. Redis caching for home rails and
    recommendations is a follow-up.

## Payments and integrations

11. **Sandbox payments only.** The "complete checkout" endpoint is a demo helper
    (disabled in production) and the real path is an HMAC-signed webhook. No
    Stripe/Adyen SDK is integrated, no invoices/refunds/dunning are implemented,
    and no card data is handled.
12. **Email and notification integrations are not implemented.** The brief lists
    email as part of Assessment 08; the outbox table exists but no provider is
    wired. This is a partial item.
13. **No real CDN.** Signed URL generation and edge revalidation semantics are
    demonstrated against the API, not a CDN vendor.

## Frontend

14. **The player is a simulated sandbox player** with a timeline and manifest
    preview, not an HLS.js video element. Playback authorization, session
    heartbeat, expiry and progress sync are exercised.
15. **No server-side rendering of personalized data.** Catalogue pages are client
    components using TanStack Query; SEO metadata is static. SSR/streaming with
    per-user data is a follow-up.
16. **No internationalization or subtitles UI.** Language is stored in metadata;
    subtitle assets are modelled but not rendered.
17. **Playwright specs are not executed here** because browser binaries are not
    installed. The specs are included in `e2e/`.

## Security and operations

18. **Access tokens cannot be revoked before expiry** (15 min). This is a
    deliberate stateless trade-off; critical mutations reload the user and
    re-check state. A token denylist would close the window.
19. **No MFA, SSO, CAPTCHA or account recovery.** Out of scope for the sandbox.
20. **No WAF, DDoS protection, bot management or secret rotation automation.**
21. **Observability is basic.** In-process metrics and JSON logs are provided;
    Prometheus, tracing, dashboards and paging integrations are documented but not
    deployed.
22. **TLS certificates in Compose are self-signed** for local demonstration; a
    managed certificate is required in production.
23. **Audit log is append-only by convention**, not enforced by database
    permissions or a trigger. Production should revoke UPDATE/DELETE on
    `audit_log` from the application role.
24. **CI has not run on GitHub in this environment.** The workflow is complete and
    the same commands were executed locally; evidence is captured in
    `docs/evidence/`. Container builds are defined but not executed here because
    Docker is unavailable.
25. **Backup evidence uses SQLite**, not PostgreSQL. The procedure and drill
    logic are equivalent, but a PostgreSQL restore drill remains to be run in a
    PostgreSQL-enabled environment.

## Data and content

26. **All data is synthetic.** Titles, users, watch history and payment events are
    generated. No PII, no real card data, no copyrighted media.
27. **Time zones and DST** are handled in UTC only; locale-specific scheduling is
    out of scope.

## Explicit non-claims

* This is not a production-ready streaming service.
* The sandbox payment, CDN and transcoder must not be presented as live
  third-party integrations.
* The 73 passing tests evidence the implemented behaviour; they do not prove
  production scale, availability or security against a determined attacker.
