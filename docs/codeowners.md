# Review ownership (CODEOWNERS-style)

This file documents required reviewers. GitHub only applies it if the file is
named `.github/CODEOWNERS`; it is kept here for clarity alongside the workflow.

```
*                                   @streamsphere/maintainers
/apps/api/src/services/playback*    @streamsphere/playback-reviewers
/apps/api/src/services/subscription* @streamsphere/billing-reviewers
/apps/api/src/middleware/auth*      @streamsphere/security-reviewers
/database/                          @streamsphere/data-reviewers
/.github/                           @streamsphere/maintainers
/deploy/                            @streamsphere/security-reviewers
/docs/security.md                   @streamsphere/security-reviewers
```

Rules: two approvals for database, billing, playback, auth and CI changes; one
approval elsewhere. Security reviewers check the review checklist in
`docs/git-workflow.md`.
