# API guide

Interactive documentation is served by the API itself:

* Swagger UI — `http://localhost:4000/api/v1/docs`
* OpenAPI 3.0 JSON — `http://localhost:4000/api/v1/openapi.json`
* Postman — `postman/StreamSphere.postman_collection.json`

Base URL: `http://localhost:4000/api/v1` (production: `https://<host>/api/v1`).

## Conventions

* **Success** `{ "data": ..., "meta": { ... } }` — `meta` carries pagination.
* **Error** `{ "error": { "code": "...", "message": "..." }, "requestId": "..." }`.
* `Authorization: Bearer <accessToken>` for protected routes.
* `Content-Type: application/json` except the raw upload endpoint.
* Timestamps are UTC ISO-8601. Money is integer cents.
* Pagination: `?page=1&limit=12` (`limit` capped at 50).

### Error codes

| Code | HTTP | Meaning |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Body/query failed schema validation |
| `UNAUTHORIZED` | 401 | Missing/expired token or bad credentials |
| `TOKEN_REUSED` | 401 | Refresh token replay; family revoked |
| `FORBIDDEN` | 403 | Role not permitted |
| `ENTITLEMENT_REQUIRED` | 403 | Subscription required for this title |
| `DEVICE_LIMIT_REACHED` | 403 | Concurrent stream limit |
| `SESSION_EXPIRED` | 403 | Session ended, expired or revoked |
| `NOT_FOUND` | 404 | Unknown resource (also used for ownership mismatches) |
| `CONFLICT` / `DUPLICATE` | 409 | Unique constraint or duplicate event |
| `UPLOAD_REJECTED` | 400 | Size, MIME, magic-byte or checksum mismatch |
| `RATE_LIMITED` | 429 | Too many requests |
| `DEPENDENCY_UNAVAILABLE` | 503 | Required downstream unavailable |

## Endpoint summary

### Auth

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/register` | public | Create viewer; returns user + tokens |
| POST | `/auth/login` | public | Exchange credentials for tokens |
| POST | `/auth/refresh` | refresh token | Rotate; reuse revokes the family |
| POST | `/auth/logout` | refresh token | Revoke the token family |
| GET | `/auth/me` | bearer | User, permissions, entitlement |

### Catalog

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/catalog/titles` | public | Published list; `q, genre, kind, sort, page, limit` |
| GET | `/catalog/titles/{slug}` | public | Detail + episodes + renditions + playability |
| GET | `/catalog/home` | public | Featured + rails (+ continue watching when signed in) |
| GET | `/catalog/genres` | public | Genres with published counts |
| GET | `/catalog/recommendations` | bearer | Python ranking with local fallback |

### Playback

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/playback/sessions` | bearer | Entitlement + device check; open session |
| GET | `/playback/sessions` | bearer | Recent sessions |
| POST | `/playback/sessions/{id}/heartbeat` | bearer | Keep session alive |
| POST | `/playback/sessions/{id}/token` | bearer | Mint 120 s signed token |
| POST | `/playback/sessions/{id}/end` | bearer | End + revoke tokens |
| GET | `/playback/stream?token=` | token | Edge revalidation + sandbox manifest |
| POST | `/playback/progress` | bearer | Idempotent progress upsert |
| GET | `/playback/progress/{titleId}` | bearer | Progress for a title |
| GET | `/playback/history` | bearer | Watch history |

### Playlists

`GET/POST /playlists`, `GET/PATCH/DELETE /playlists/{id}`,
`POST /playlists/{id}/items`, `DELETE /playlists/{id}/items/{titleId}` — all
bearer, all ownership-scoped.

### Subscriptions

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/plans` | public | Available plans |
| GET | `/subscriptions/me` | bearer | Subscription + computed entitlement |
| POST | `/subscriptions/checkout` | bearer | Create sandbox checkout |
| POST | `/subscriptions/checkout/complete` | bearer | Sandbox-only helper (disabled in production) |
| POST | `/subscriptions/me/cancel` | bearer | `{ immediate?: boolean }` |
| POST | `/subscriptions/me/resume` | bearer | Undo scheduled cancellation |
| POST | `/webhooks/payments` | HMAC | Idempotent provider webhook |
| GET | `/support/subscriptions/{userId}` | support/admin | Read-only entitlement lookup |

### Media and jobs

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/media/uploads` | media_ops/admin | Create asset + signed upload URL |
| PUT | `/media/uploads/{id}/content` | signature | Raw bytes; validates size/MIME/checksum/magic bytes |
| GET | `/media/assets/{id}` | ops/editor/admin | Asset status and renditions |
| GET | `/admin/jobs` | media_ops/admin | Job list (`?status=`) |
| POST | `/admin/jobs/{id}/retry` | media_ops/admin | Controlled retry |
| POST | `/admin/jobs/run` | media_ops/admin | Drain due jobs (demo) |
| POST | `/admin/jobs/{id}/process` | media_ops/admin | Process one job |

### Admin

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET/POST | `/admin/titles` | editor/admin | List all / create draft |
| PATCH | `/admin/titles/{id}` | editor/admin | Update metadata |
| POST | `/admin/titles/{id}/publish` | editor/admin | Publish (requires ready rendition) |
| POST | `/admin/titles/{id}/archive` | editor/admin | Archive |
| POST | `/admin/titles/{id}/episodes` | editor/admin | Add episode (series only) |
| GET | `/admin/analytics/overview` | editor/admin | KPIs, top titles, plan mix |
| GET | `/admin/analytics/jobs` | media_ops/admin | Job summary |
| POST | `/admin/analytics/synthetic-history` | admin | Seed synthetic history |
| GET | `/admin/audit` | admin | Append-only audit trail |
| GET | `/admin/users` | admin | Synthetic user list |

### Ops

`GET /health`, `GET /ready`, `GET /metrics`, `GET /openapi.json`, `GET /docs`.

## Worked example: authorized playback

```bash
BASE=http://localhost:4000/api/v1

# 1. login
TOKENS=$(curl -s -X POST "$BASE/auth/login" -H 'content-type: application/json' \
  -d '{"email":"viewer@streamsphere.dev","password":"StreamSphere@2026"}')
ACCESS=$(echo "$TOKENS" | python -c "import sys,json;print(json.load(sys.stdin)['data']['tokens']['accessToken'])")

# 2. start a session for the seeded premium title
SESSION=$(curl -s -X POST "$BASE/playback/sessions" \
  -H "authorization: Bearer $ACCESS" -H 'content-type: application/json' \
  -d '{"titleId":"title_001","deviceName":"CLI","fingerprint":"cli-1"}')
SID=$(echo "$SESSION" | python -c "import sys,json;print(json.load(sys.stdin)['data']['session']['id'])")

# 3. mint a 120 s token
GRANT=$(curl -s -X POST "$BASE/playback/sessions/$SID/token" -H "authorization: Bearer $ACCESS")
TOKEN=$(echo "$GRANT" | python -c "import sys,json;print(json.load(sys.stdin)['data']['token'])")

# 4. fetch the manifest (server revalidates everything)
curl -s "$BASE/playback/stream?token=$TOKEN" | head
```

To see the capstone behaviour, cancel the subscription immediately
(`POST /subscriptions/me/cancel {"immediate":true}`) and repeat step 4 with the
same token: the API returns `403 SESSION_EXPIRED`.

## Webhook signature

```bash
SECRET=whsec_sandbox_placeholder
BODY='{"id":"evt_demo_001","type":"checkout.completed","data":{"userId":"user_1","planCode":"standard"}}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | awk '{print $2}')
curl -X POST "$BASE/webhooks/payments" \
  -H "content-type: application/json" -H "x-streamsphere-signature: $SIG" \
  --data "$BODY"
```

Repeating the same request is safe: the provider event id is unique and the second
call returns a duplicate acknowledgement without changing state.

## Versioning

All routes live under `/api/v1`. Breaking changes require a new version; additive
response fields are allowed within v1. Deprecations are announced in
`CHANGELOG.md` one release ahead.
