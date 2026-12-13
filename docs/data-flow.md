# Data flows

## 1. Sign-in, refresh rotation and revocation

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant A as Express API
  participant D as Database

  B->>A: POST /auth/login {email,password}
  A->>D: SELECT user by email
  A->>A: bcrypt.compare (constant-work failure path)
  A->>D: INSERT refresh_token(hash, family_id)
  A-->>B: access JWT (15 min) + refresh token (30 d)

  B->>A: GET /catalog/home (Bearer access)
  A->>A: verify JWT, load user, rate limit

  Note over B,A: access token expires
  B->>A: POST /auth/refresh {refreshToken}
  A->>D: SELECT token by hash
  alt token active and unused
    A->>D: mark replaced_by, insert rotated token
    A-->>B: new access + new refresh
  else token already used (replay)
    A->>D: revoke entire token family
    A-->>B: 401 TOKEN_REUSED
  end
```

*Refresh tokens are stored only as SHA-256 hashes, grouped by family. Reuse of a
consumed token revokes every descendant, so a stolen token cannot outlive the
legitimate user's next refresh.*

## 2. Playback authorization and the expired-subscriber guarantee

```mermaid
sequenceDiagram
  autonumber
  participant V as Viewer
  participant A as Express API
  participant D as Database
  participant E as Stream edge / CDN
  participant S as Subscription sweeper

  V->>A: POST /playback/sessions {titleId, device}
  A->>D: evaluate entitlement + active sessions
  alt no entitlement for premium title
    A-->>V: 403 ENTITLEMENT_REQUIRED
  else concurrent stream limit reached
    A-->>V: 409 DEVICE_LIMIT_REACHED
  else allowed
    A->>D: INSERT session(active, expires=now+4h)
    A-->>V: session id
  end

  V->>A: POST /playback/sessions/:id/token
  A->>D: re-check session, entitlement, plan quality
  A->>D: INSERT playback_token(hash, expires=now+120s)
  A-->>V: signed token + manifest URL

  V->>E: GET manifest?token=...
  E->>A: revalidate token hash, expiry, revocation,
  Note over E,A: session status, subscription status, title tier
  alt valid
    A-->>E: manifest (short-lived)
    E-->>V: video segments
  else lapsed/revoked
    A-->>E: 403
    E-->>V: playback denied
  end

  S->>D: expire lapsed subscriptions
  S->>D: revoke sessions + playback tokens
  V->>E: replay captured manifest URL
  E->>A: revalidate (now fails)
  A-->>V: 403 PLAYBACK_DENIED
```

Replay protection does not depend on the URL expiring. The URL is short-lived, but
the decisive control is the **server-side revalidation of session + entitlement +
token revocation on every request**. Tests:
`playback.test.ts > blocks an expired subscriber from replaying an old signed playback URL`
and `subscriptions.test.ts > expires a lapsed subscription and revokes playback`.

## 3. Sandbox payment webhook (idempotent)

```mermaid
sequenceDiagram
  autonumber
  participant P as Payment sandbox
  participant A as Express API
  participant D as Database

  P->>A: POST /webhooks/payments (raw JSON + HMAC header)
  A->>A: HMAC-SHA256(raw body) vs header (timing-safe)
  A->>D: INSERT payment_event(provider_event_id UNIQUE)
  alt duplicate event id
    A-->>P: 200 { duplicate: true }
  else new event
    A->>D: BEGIN IMMEDIATE
    A->>D: upsert subscription / extend period
    A->>D: COMMIT
    A-->>P: 200 { processed: true, subscriptionId }
  end
```

The handler is safe to retry: the idempotency key is the provider's event id, not
the payload hash. Signature verification happens before parsing to avoid
confused-deputy issues.

## 4. Upload, validation and retry-safe processing

```mermaid
sequenceDiagram
  autonumber
  participant O as Media operator
  participant A as Express API
  participant F as Local/S3 storage
  participant D as Database
  participant W as Job runner
  participant P as FastAPI

  O->>A: POST /media/uploads {titleId,fileName,mimeType,bytes}
  A->>A: role check + Zod + size/MIME allow-list
  A->>D: INSERT asset(uploading) + signed upload URL
  A-->>O: uploadUrl + required headers
  O->>F: PUT bytes to signed URL
  F->>A: PUT /media/uploads/:id/content
  A->>A: verify signature, size, magic bytes, checksum
  alt invalid
    A->>D: mark quarantined
    A-->>O: 400 UPLOAD_REJECTED
  else valid
    A->>D: asset ready + jobs(type:assetId idempotency)
    A-->>O: 201 { idempotent: false }
  end

  W->>D: claim due jobs (next_attempt_at <= now)
  W->>P: POST /transcode/plan (1.5 s timeout)
  alt Python available
    P-->>W: renditions + estimate
  else timeout / 5xx
    W->>W: deterministic fallback plan
  end
  W->>D: renditions + job succeeded (or failed with backoff)
  Note over W,D: attempt 3 failure => status dead, manual retry endpoint
```

*Job keys are `type:assetId`, so a repeated upload or retry cannot create duplicate
renditions. Backoff is exponential (`2^attempt` seconds, capped), and `dead` jobs
require an explicit operator retry — a controlled recovery path rather than an
infinite loop.*

## 5. Progress sync and continue watching

```mermaid
sequenceDiagram
  autonumber
  participant B as Player
  participant A as API
  participant D as Database

  B->>A: POST /playback/progress {titleId, position, duration}
  A->>D: upsert watch_progress (PK user,title,episode)
  A->>D: INSERT analytics_event(watch_progress)
  A-->>B: 200
  Note over B: every 10 s and on pause/stop; failures are ignored
  B->>A: GET /playback/progress/:titleId
  A-->>B: last positions ordered by updated_at
  Note over A,D: /catalog/home merges progress into the Continue watching rail
```

Progress writes are last-write-wins per `(user,title,episode)`. Position is clamped
to a valid range server-side; completion is set when position reaches ~95% of the
duration.

## 6. Recommendation fallback

```mermaid
sequenceDiagram
  participant A as API
  participant P as FastAPI
  participant D as Database

  A->>D: user history + published catalogue
  A->>P: POST /recommendations (2 s timeout)
  alt service healthy
    P-->>A: ranked items + strategy
  else unavailable
    A->>A: local genre/freshness ranking
    Note right of A: meta.strategy = local-popularity
  end
  A-->>A: hide already-completed titles, cap to limit
```

The UI labels which strategy produced the rail, so a degraded fallback is visible
rather than silently pretending to be personalized.
