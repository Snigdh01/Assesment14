## Summary

<!-- What changed and why. Link the assessment or issue. -->

## Assessment / requirement

- [ ] Assessment: <!-- e.g. 07 Playback session engine -->

## Verification

- [ ] `npm run test:api`
- [ ] `npm run test:web`
- [ ] `npm run test:python`
- [ ] `npm --prefix apps/web run build`
- [ ] Manual smoke: login → browse → subscribe → session → token → progress

## Risk and security review

- [ ] Authorization/entitlement enforced server-side
- [ ] Input validated (Zod/Pydantic), SQL parameterized
- [ ] No secrets, PII or copyrighted media committed
- [ ] Upload/playback/webhook controls unchanged or covered by tests
- [ ] Error responses safe (no stack traces/SQL/secrets)

## Schema / operations

- [ ] No schema change
- [ ] Migration added and documented; rollback/backfill plan:
- [ ] Env var or dependency change documented in `.env.example` / README
- [ ] Release notes updated (`CHANGELOG.md`)

## Screenshots / evidence

<!-- Attach test output, screenshots, or API responses. -->
