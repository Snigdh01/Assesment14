# Test plan and evidence

## Strategy

StreamSphere is tested at five layers. The rule for every feature is: **at least
one success path, one invalid-input path, one authorization/boundary path, and one
failure path**, as required by the brief.

| Layer | Tool | Count | Focus |
| --- | --- | --- | --- |
| API integration | Vitest + Supertest | 45 | HTTP contracts, auth, entitlements, concurrency, failure recovery |
| Web unit/component | Vitest + React Testing Library | 15 | Rendering, accessibility labels, API client refresh/error handling, formatting |
| Python service | pytest + HTTPX/FastAPI TestClient | 13 | Validation, planning, thumbnails, ranking, analytics, performance budgets |
| Static checks | TypeScript (`tsc --noEmit`) | 2 workspaces | Type safety |
| Production build | Next.js | 1 | 13 routes compile and prerender |

Total automated tests: **73**.

Additionally, `npm run backup:drill` verifies snapshot integrity, restore
correctness, row-count equality, foreign keys and functional spot checks.

## API suites (45)

### `auth.test.ts` (6)
* register with strong password; reject weak password (400)
* duplicate registration and wrong credentials produce indistinguishable 401s
* refresh rotation; replay of a used refresh token revokes the family
* logout revokes the refresh token; malformed access token rejected
* `/auth/me` returns user, permissions and entitlement
* errors never leak stack traces or secrets

### `catalog.test.ts` (9)
* only published titles listed; pagination metadata correct
* limit clamped (boundary)
* search by name and synopsis
* filter by genre and kind
* title detail includes episodes + ready renditions
* unknown slug → 404
* home rails include continue-watching for signed-in viewers
* recommendations fall back locally when Python is offline (failure path)
* recommendations require authentication

### `playback.test.ts` (7)
* active subscriber gets a signed manifest; manifest content is correct
* premium denied without subscription; free title allowed
* **expired subscriber cannot replay an old signed URL** (capstone)
* concurrent stream limit enforced; same device/title reuses the session
* tampered token and ended-session token rejected
* another user's session is not visible (horizontal privilege)
* progress sync is idempotent and completion is reported

### `media.test.ts` (6)
* viewers and unsupported formats rejected at upload init
* signed upload validates content and queues jobs
* unsigned, oversized and spoofed MIME uploads rejected
* duplicate jobs do not duplicate renditions (idempotency)
* failing job reaches `dead` and can be retried (recovery)
* job queue hidden from unauthorized roles

### `subscriptions.test.ts` (6)
* plans are public
* checkout + idempotent webhook activation
* unsigned/tampered webhook and invalid event rejected
* cancel-at-period-end retains entitlement; resume restores it
* immediate cancellation revokes live playback (entitlement mismatch)
* support can inspect entitlements; viewers cannot

### `playlists.test.ts` (4)
* list/create/update with validation
* add, deduplicate and remove items; positions compacted
* ownership isolation → 404 on another user's playlist
* authentication required

### `security.test.ts` (7)
* only editors/admins create titles
* metadata validation; cannot publish without a ready rendition
* publish with ready rendition writes an audit entry
* episodes only for series; duplicates rejected
* analytics shape for admins
* health/readiness/metrics/OpenAPI available
* safe errors for malformed JSON and unknown routes

## Web tests (15)

* `format.test.ts` (5): duration/clock/money/percent/initials/date edge cases.
* `api.test.ts` (4): bearer attachment, single refresh-and-retry, typed
  `ApiError` with request id, session clearing on failed refresh.
* `components.test.tsx` (6): poster link + badges, accessible progress, error
  retry, empty state action, loading grid `aria-busy`, auth-required links.

The web build is also verified (`docs/evidence/web-build.txt`), covering all 13
routes including dynamic detail/watch pages.

## Python tests (13)

* health; inspect; unsupported MIME/oversize rejection
* transcode ladder scales with source; images rejected
* thumbnail is a real PNG with correct dimensions and key
* cold-start recommendations deterministic
* genre-affinity ranking excludes watched titles
* limit and empty-catalogue validation
* fallback when all titles are watched
* analytics rates and unknown event rejection
* performance budget: 50 rankings over 200 titles < 2 s; 1,000 events < 1 s

Benchmark (500 titles, 40 history items, 200 iterations):
p50 3.338 ms, p95 5.396 ms, max 18.898 ms; 5,000 analytics events 7.469 ms.
Evidence: `docs/evidence/python-benchmark.txt`.

## Commands

```bash
npm run test:api        # 45
npm run test:web        # 15
npm run test:python     # 13
npm test                # all of the above
npm --prefix apps/api run typecheck
npm --prefix apps/web run typecheck
npm --prefix apps/web run build
npm --prefix apps/api run backup:drill
```

## Captured evidence

| File | Contents |
| --- | --- |
| `docs/evidence/api-tests.txt` | Verbose Vitest output, 7 files / 45 passed |
| `docs/evidence/web-tests.txt` | Vitest output, 3 files / 15 passed |
| `docs/evidence/python-tests.txt` | pytest, 13 passed |
| `docs/evidence/api-typecheck.txt` | `tsc --noEmit`, exit 0 |
| `docs/evidence/web-typecheck.txt` | `tsc --noEmit`, exit 0 |
| `docs/evidence/web-build.txt` | Next.js production build, 13 routes |
| `docs/evidence/python-benchmark.txt` | Latency benchmark |
| `docs/evidence/backup-restore.txt` | Backup/restore drill, PASS |
| `docs/evidence/backup-restore.json` | Machine-readable drill result |
| `docs/evidence/screenshots/` | 13 captured UI states from the running stack |
| `.github/workflows/ci.yml` | CI definition for all of the above |

## Playwright (end-to-end)

`e2e/streamsphere.spec.ts` contains two browser journeys:

1. viewer signs in, opens a premium title, authorizes playback, sees a signed
   manifest preview and progress sync;
2. editor opens the studio, creates a draft, and sees it in the admin catalogue.

Run:

```bash
npx playwright install chromium   # one-time, downloads the browser
npx playwright test
```

The browser binaries are **not installed in this environment**, so these specs
are provided but their execution is not claimed as evidence. This is recorded in
`limitations.md`.

## Why no coverage percentage is claimed

Coverage tooling is configured (`npm --prefix apps/api run coverage`) and CI
uploads the artifact, but the submission does not assert a specific percentage.
Behavioural coverage of the brief's required failure paths is documented above
and is the meaningful measure here.
