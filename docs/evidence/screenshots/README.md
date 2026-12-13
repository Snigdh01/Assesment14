# Screenshot evidence

Captured from the running stack (API on `:4000`, Next.js production server on
`:3000`) using the in-app browser on 2026-12-13. The database is the seeded
synthetic demo database plus one controlled media upload during the admin session.

| File | View | Role |
| --- | --- | --- |
| `01-home.jpeg` | Anonymous home, hero and rails | guest |
| `02-login.jpeg` | Sign-in screen with demo account shortcuts | guest |
| `03-login-filled.jpeg` | Demo credentials filled in | guest |
| `04-home-viewer.jpeg` | Personalized home with continue watching | viewer |
| `05-browse.jpeg` | Catalogue browse with filters and pagination | viewer |
| `06-title-detail.jpeg` | Title detail, episodes, playback availability | viewer |
| `07-player-authorized.jpeg` | Sandbox player after server-side authorization, manifest preview | viewer |
| `08-account.jpeg` | Membership, entitlement, plan checkout | viewer |
| `09-playlists.jpeg` | Playlists management | viewer |
| `10-admin-overview.jpeg` | Studio analytics overview | admin |
| `11-admin-titles.jpeg` | Studio catalogue with create/publish/archive | admin |
| `12-admin-jobs.jpeg` | Media processing queue after a successful upload | admin |
| `13-admin-audit.jpeg` | Append-only audit trail | admin |

These images supplement the command-output evidence in this directory. Playback
authorization shown in `07-player-authorized.jpeg` was produced by the real
entitlement + token flow, not a mocked UI state.
