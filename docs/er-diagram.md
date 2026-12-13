# Entity relationship model

The canonical PostgreSQL DDL is `database/migrations/001_init.sql`. The SQLite
mirror used locally is `apps/api/src/db/schema.ts`. Both keep the same table and
column names.

```mermaid
erDiagram
  USERS ||--o{ REFRESH_TOKENS : owns
  USERS ||--o{ SUBSCRIPTIONS : holds
  USERS ||--o{ DEVICES : registers
  USERS ||--o{ PLAYBACK_SESSIONS : starts
  USERS ||--o{ WATCH_PROGRESS : records
  USERS ||--o{ PLAYLISTS : curates
  USERS ||--o{ AUDIT_LOG : acts

  PLANS ||--o{ SUBSCRIPTIONS : priced_by
  SUBSCRIPTIONS ||--o{ PAYMENT_EVENTS : reconciled_by

  TITLES ||--o{ TITLE_GENRES : tagged
  GENRES ||--o{ TITLE_GENRES : classifies
  TITLES ||--o{ EPISODES : contains
  TITLES ||--o{ MEDIA_ASSETS : has
  TITLES ||--o{ RENDITIONS : delivers
  TITLES ||--o{ WATCH_PROGRESS : tracked
  TITLES ||--o{ PLAYLIST_ITEMS : listed
  TITLES ||--o{ ANALYTICS_EVENTS : measured

  MEDIA_ASSETS ||--o{ RENDITIONS : encodes
  MEDIA_ASSETS ||--o{ PROCESSING_JOBS : queued

  DEVICES ||--o{ PLAYBACK_SESSIONS : used_for
  PLAYBACK_SESSIONS ||--o{ PLAYBACK_TOKENS : authorized_by
  PLAYBACK_SESSIONS ||--o{ ANALYTICS_EVENTS : emits
  PLAYLISTS ||--o{ PLAYLIST_ITEMS : contains

  USERS {
    text id PK
    text email UK
    text password_hash
    text display_name
    text role "viewer|content_editor|media_ops|subscription_support|admin"
    timestamptz created_at
  }
  TITLES {
    text id PK
    text slug UK
    text name
    text kind "movie|series"
    int release_year
    text status "draft|in_review|published|archived"
    text access_tier "free|premium"
    text max_quality
    timestamptz published_at
  }
  MEDIA_ASSETS {
    text id PK
    text title_id FK
    text kind "source|rendition|thumbnail|subtitle"
    text storage_key UK
    text mime_type
    bigint bytes
    text checksum
    text status
  }
  PROCESSING_JOBS {
    text id PK
    text asset_id FK
    text type "transcode|thumbnail|metadata"
    text status "queued|running|succeeded|failed|dead"
    int attempts
    text idempotency_key UK
    timestamptz next_attempt_at
  }
  SUBSCRIPTIONS {
    text id PK
    text user_id FK
    text plan_id FK
    text status "trialing|active|past_due|canceled|expired"
    timestamptz current_period_end
    bool cancel_at_period_end
    text provider_ref UK
  }
  PLAYBACK_SESSIONS {
    text id PK
    text user_id FK
    text title_id FK
    text device_id FK
    text status "active|ended|expired|revoked"
    timestamptz started_at
    timestamptz expires_at
  }
  PLAYBACK_TOKENS {
    text id PK
    text session_id FK
    text token_hash UK
    timestamptz expires_at
    timestamptz revoked_at
  }
  WATCH_PROGRESS {
    text user_id PK
    text title_id PK
    text episode_id PK
    int position_seconds
    int duration_seconds
    bool completed
  }
  PAYMENT_EVENTS {
    text id PK
    text provider_event_id UK
    text type
    jsonb payload
  }
```

## Invariants

| Invariant | Enforcement |
| --- | --- |
| Email and slug uniqueness | `UNIQUE` constraints |
| One active subscription per user | Partial unique index on `(user_id) WHERE status IN ('trialing','active','past_due')` |
| One processing job per type+asset | `processing_jobs.idempotency_key UNIQUE` |
| Payment replay safety | `payment_events.provider_event_id UNIQUE` |
| One playlist entry per title | `UNIQUE(playlist_id, title_id)` |
| Progress uniqueness | `PRIMARY KEY(user_id, title_id, episode_id)` |
| Session integrity | FKs to users, titles, devices; status check |
| Token integrity | `token_hash UNIQUE`; FK cascade on session delete |
| Valid catalogue state | `CHECK` on kind, status, access tier |

## Indexes

* `idx_titles_status`, `idx_titles_published`, `idx_titles_name` — storefront
  filters and newest-first pagination.
* `idx_jobs_status(status, next_attempt_at)` — due-job polling.
* `idx_sessions_active(user_id, status, expires_at)` — device-limit counting.
* `idx_analytics_type`, `idx_analytics_title` — dashboards and per-title counts.
* `idx_audit_created` — admin audit screen.
* `idx_progress_user` — continue-watching rail.

`view_count` is computed from `analytics_events` rather than stored
denormalized. This keeps the catalogue read model honest at the cost of a
correlated subquery; a materialized view is a documented production follow-up.
