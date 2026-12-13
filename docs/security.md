# Security model

## Threat model (assessment scope)

| Asset | Threat | Control |
| --- | --- | --- |
| Playback rights | Expired subscriber replays a captured manifest URL | Revalidate token + session + entitlement on every stream request |
| Subscription state | Forged or replayed payment webhook | HMAC-SHA256 over raw body + unique provider event id |
| Accounts | Credential stuffing, token theft | bcrypt, generic errors, auth rate limit, short access TTL, refresh rotation with family revocation |
| Catalogue | Draft/unpublished content leak | `status = 'published'` filter on every public query; admin-only draft access |
| Media | Malicious upload, content-type spoofing | Role gate, size cap, MIME allow-list, magic-byte sniff, checksum, quarantine |
| User data | Horizontal privilege escalation | Resource ownership checks on playlists/progress/sessions; role checks on studio/support routes |
| Infrastructure | Header injection, clickjacking, MIME sniffing | Helmet, nginx security headers, CORS allow-list, `nosniff`, frame options |
| Secrets | Credential leakage in git/logs | `.env` ignored, placeholders in `.env.example`, redacted structured logs |

Out of scope for the sandbox: real card processing, DRM license issuance, bot
management, WAF tuning, and multi-region failover. These are called out in
[`limitations.md`](limitations.md).

## Authentication

* **Passwords** — bcrypt with per-user salt (cost 10). Login runs the hash
  comparison even for unknown emails to reduce timing leakage, and always returns
  `401 INVALID_CREDENTIALS` with the same message.
* **Access token** — HS256 JWT, 15 minute TTL, `sub`, `role`, `jti`, `iat`, `exp`.
  The middleware also reloads the user, so a deleted user cannot keep using a
  valid token.
* **Refresh token** — 256-bit random value, stored as SHA-256 hash, 30 day TTL,
  rotated on every refresh. Tokens belong to a family; presenting a consumed token
  revokes the family (`TOKEN_REUSED`) and forces re-authentication.
* **Logout** — revokes the presented refresh token's family. The access token
  remains valid until expiry (15 min), which is the accepted trade-off for
  stateless access tokens; critical mutations re-check the database.

## Authorization (RBAC)

Coarse role checks are middleware; resource checks are service-level.

| Capability | viewer | content_editor | media_ops | subscription_support | admin |
| --- | :-: | :-: | :-: | :-: | :-: |
| Browse published catalogue | ✓ | ✓ | ✓ | ✓ | ✓ |
| Playback own sessions / progress | ✓ | ✓ | ✓ | ✓ | ✓ |
| Own playlists | ✓ | ✓ | ✓ | ✓ | ✓ |
| Create/edit/publish titles | | ✓ | | | ✓ |
| Upload and process media | | | ✓ | | ✓ |
| View job queue / retry jobs | | | ✓ | | ✓ |
| Inspect any user's entitlement | | | | ✓ | ✓ |
| Analytics overview | | ✓ | | | ✓ |
| Audit log, user list, synthetic history | | | | | ✓ |
| Subscribe/cancel own plan | ✓ | ✓ | ✓ | ✓ | ✓ |

Draft and archived titles are excluded from public list/detail/home/search
queries, not merely hidden in the UI.

### Resource-level checks

* Playlist reads/mutations verify `playlist.user_id = req.user.id` (404 on
  mismatch to avoid enumeration).
* Playback session operations verify the session belongs to the caller.
* Progress keys are always scoped by the authenticated user id.
* Support lookup is read-only and limited to entitlement + public user fields.
* Admin writes record `actor_id` and `request_id` in `audit_log`.

## Playback token design

```text
token = base64url(payload) . HMAC-SHA256(payload, PLAYBACK_SIGNING_SECRET)
payload = { sid, uid, tid, exp: now + 120s, jti }
```

* Only `sha256(token)` is persisted (`playback_tokens.token_hash`), so a database
  read cannot mint a usable URL.
* The stream handler verifies signature, finds the hash, checks expiry and
  `revoked_at`, then re-evaluates the session (active, not expired) and the
  entitlement (active/trialing, period end in the future).
* Ending a session or expiring a subscription revokes tokens immediately. The
  CDN/edge is never trusted to make the final decision alone.
* Manifest content is a sandbox HLS-like document; no real DRM keys exist.

## Input validation and output safety

* Every request body/query is parsed with Zod on the server; unknown fields are
  stripped or rejected by schema. No frontend-only validation is trusted.
* Upload validation checks declared size, actual size, MIME allow-list, magic
  bytes, and SHA-256 checksum; mismatches quarantine the asset.
* Error responses use stable codes and safe messages. Stack traces, SQL, secrets
  and internal paths are never returned.
* SQL uses prepared statements with bound parameters everywhere.
* React escapes output by default; the only `dangerouslySetInnerHTML` usage is
  absent. Manifest preview renders as text inside `<pre>`.
* Pagination is capped (`limit <= 50`) to prevent unbounded scans.

## Rate limiting and abuse resistance

A lightweight in-process limiter protects auth endpoints (10 attempts/minute per
IP+route) in the demo; nginx adds `limit_req` at the edge for the whole `/api/`.
Production should use Redis-backed counters shared across replicas.

## Webhooks

* HMAC signature is computed over the **raw** request body and compared with
  `crypto.timingSafeEqual`.
* The event id is the idempotency key (`payment_events.provider_event_id`).
* Only an allow-listed set of event types is accepted; anything else is a
  validation error, not a state change.
* The sandbox "complete checkout" helper is disabled when `NODE_ENV=production`.

## Secrets and configuration

* `.env` is git-ignored. `.env.example` contains placeholders only.
* The API fails closed in Compose because `JWT_ACCESS_SECRET`,
  `JWT_REFRESH_SECRET` and `PLAYBACK_SIGNING_SECRET` are required variables.
* Development defaults exist so tests and local runs work, but they are clearly
  labelled and must not be used in a deployed environment.
* Logs include request id, method, path, status, duration and error code; they do
  not include passwords, tokens, card data or raw bodies.

## Dependency and supply chain

* Lockfiles are committed for both Node workspaces.
* CI runs typechecks and tests; container builds are gated on green tests.
* Recommended production additions: `npm audit --omit=dev`, Trivy image scanning,
  Dependabot, and SBOM generation (see CI follow-ups in `limitations.md`).

## Security test evidence

`apps/api/src/tests/security.test.ts` covers:

* missing/invalid tokens and expired access tokens;
* viewer cannot access editor/admin routes;
* media operator cannot publish titles;
* playlist ownership isolation;
* unsafe webhook payload rejection;
* oversized/unsigned/spoofed upload rejection;
* audit entries for privileged actions.

Run `npm run test:api` and see `docs/evidence/api-tests.txt`.
