# Git workflow

## Branching and protection

* `main` is protected: no direct pushes, no force pushes, linear history required.
* Work happens on short-lived branches: `feat/<area>-<slug>`, `fix/<area>-<slug>`,
  `docs/<slug>`, `chore/<slug>`.
* Required checks: `API (typecheck, tests, coverage)`, `Web (tests, typecheck,
  production build)`, `Python service (pytest, benchmark)`, `Container definitions
  build`.
* At least one reviewer; two for `database/`, `security`, billing, playback or CI
  changes. `CODEOWNERS` routes those reviews.
* Squash merge with a conventional commit subject.

## Commit convention

```
feat(playback): revalidate entitlement on every manifest request
fix(media): reject spoofed content types by sniffing magic bytes
docs(assessments): map assessment 12 to the test plan
chore(ci): cache npm and pip dependencies
```

The body explains the *why*, the test that proves it, and any migration or
rollback note. Never commit secrets, database files, storage blobs or `.env`.

## Schema and processing versioning

* Migrations are numbered and forward-only (`database/migrations/001_init.sql`).
  `schema_versions` records application. A schema change and the code that needs it
  ship in the same PR, with a backfill plan for existing rows.
* Processing changes (rendition ladder, idempotency key shape, backoff policy) are
  treated as versioned contracts: the API and Python service agree on request
  fields, and old queued jobs must remain processable.
* Breaking an API response requires `/api/v2`; additive fields are allowed in v1.

## Review checklist (media security focus)

- [ ] Entitlement/authorization enforced server-side, not in the UI.
- [ ] New/changed SQL uses bound parameters; no string interpolation of input.
- [ ] Partial unique indexes / idempotency keys preserved for job and billing paths.
- [ ] Upload validation: declared size, actual size, MIME allow-list, magic bytes,
      checksum, quarantine path.
- [ ] Playback token TTL, hash-at-rest and revocation semantics unchanged.
- [ ] Webhook signature verified over the raw body; event id deduplicated.
- [ ] Errors safe (no stack traces, SQL, secrets); logs redacted.
- [ ] Tests updated for success, invalid input, authorization and failure paths.
- [ ] Docs and `CHANGELOG.md` updated; migration/rollback note present.
- [ ] No secret, PII or copyrighted media added.

## Release process

1. Update `CHANGELOG.md` under `Unreleased`, then rename to the version.
2. Tag `vMAJOR.MINOR.PATCH`; CI builds immutable images.
3. Deploy to staging; run the smoke path (login → browse → subscribe → session →
   token → progress → cancel).
4. Promote the same image digest to production; watch error rate/p95 for 30 min.
5. Roll back by redeploying the previous digest. Prefer a compensating migration
   over a destructive rollback.

## Release notes

Every release lists: user-visible changes, schema/migration changes, security
changes, operational notes (env vars, limits, flags), and known issues. See
`CHANGELOG.md` for the current entry.
