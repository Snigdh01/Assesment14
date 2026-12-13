# StreamSphere Web

Next.js 15 App Router + React 19 + TypeScript + Tailwind. A dark, responsive OTT
storefront and a role-gated studio. The UI is a client only: every authorization
decision is made by the API.

## Run

```bash
npm install
npm run dev      # http://localhost:3000 (expects API on :4000)
npm run build && npm start
npm test
npm run typecheck
```

`NEXT_PUBLIC_API_BASE_URL` defaults to `http://localhost:4000/api/v1`.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Featured hero, continue-watching/popular rails, personalized picks |
| `/browse` | Search + genre/format/sort filters, pagination, empty/error states |
| `/titles/[slug]` | Detail, episodes, renditions, playability, add to playlist, resume |
| `/watch/[slug]` | Sandbox player, session/token flow, manifest preview, progress sync |
| `/login`, `/register` | Auth forms with safe errors; demo account shortcuts |
| `/playlists` | Create/delete playlists, public toggle, item counts |
| `/account` | Membership, entitlement, plan checkout (sandbox), cancel/resume |
| `/admin` | Analytics overview (role-gated) |
| `/admin/titles` | Create drafts, publish/archive (editor/admin) |
| `/admin/jobs` | Job queue, drain/retry (media ops/admin) |
| `/admin/audit` | Append-only audit trail (admin) |

## Data and auth

* TanStack Query for server state with a shared `QueryClient`.
* `src/lib/api.ts` attaches the bearer token, unwraps `{ data }`, maps errors to a
  typed `ApiError`, and performs **one** refresh-and-retry on 401. Refresh failure
  clears the stored session.
* Tokens live in `localStorage` for the sandbox. Production should use httpOnly
  cookies with CSRF protection (see `../../docs/limitations.md`).
* `AuthProvider` exposes `user`, `ready`, `hasRole`, and login/register/logout.
* Server-side RBAC remains authoritative; the route gates are convenience only.

## Accessibility and UX

* Skip-to-content link, focus-visible rings, labelled form controls, `aria-current`
  navigation, `aria-busy` loading regions, `role="alert"` errors, live status
  regions, accessible progress labels, keyboard-operable controls.
* Responsive grids, horizontal rails with no-scrollbar overflow, loading skeletons,
  empty states and retry actions.

## Tests

15 Vitest + React Testing Library tests:

* formatting edge cases (duration, clock, money, percent, initials, dates);
* API client bearer attachment, single refresh retry, typed errors, session clear;
* poster link/badges and accessible progress;
* error retry, empty state action, loading grid, auth-required links.

Captured: `../../docs/evidence/web-tests.txt` and `web-build.txt`.
Playwright journeys live in `../../e2e/` (browsers not installed in this
environment).
