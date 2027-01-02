# Dev → staging promotion checklist

Reference issues [#31](https://github.com/AllAboard-THP/All-Aboard/issues/31) / [#32](https://github.com/AllAboard-THP/All-Aboard/issues/32). **Do not deploy staging** until this checklist is validated by the team.

**Last dev validation:** 2026-05-25 (housekeeping after PR #50–#52).

**Staging promotion:** PR [#54](https://github.com/AllAboard-THP/All-Aboard/pull/54) merged 2026-05-26; HTTPS smoke + Bob journey validated **2026-05-27**. **ADR 0003:** PR [#63](https://github.com/AllAboard-THP/All-Aboard/pull/63) + Docker fix [#74](https://github.com/AllAboard-THP/All-Aboard/pull/74); auth hash + smoke validated **2026-05-29** — [staging runbook](runbooks/staging-phase2.md).

## Product journey (dev)

- [x] SSR feed + `/requests/[id]` links OK — `https://dev.allaboard.fr` + smoke `GET /feed` / BFF
- [x] Create `/help/new` → request detail OK — e2e CI (PR #52) + code PR #51
- [x] Duplicate 409 → link to existing request OK — API tests; browser validation optional
- [x] Mentor dashboard (`alice` + tags) OK — code PR #51; manual `alice` login recommended
- [x] `pnpm verify` OK on `Dev` — CI + local 2026-05-25
- [x] `pnpm smoke:dev` OK (HTTPS dev) — base smoke 2026-05-25; auth + create + `GET /help-requests/:id` when `MVP_LOGIN_PASSWORD` exported in Dokploy (see [dev runbook](runbooks/dev-phase2.md))

## Auth (blocking public staging)

- [x] [ADR 0003](../adr/0003-authentication-users-production.md) accepted (code 2026-05-28)
- [x] `MVP_LOGIN_PASSWORD` removed from staging Dokploy (2026-05-29)
- [x] Seed accounts `bob@dev.local` / `alice@dev.local` on staging Postgres (`DEV_SEED_PASSWORD` in Dokploy; email + hash login validated 2026-05-29)

## Dokploy staging infra

- [x] Dokploy `staging` env provisioned (Web, API, Postgres) — domains `staging.allaboard.fr` / `api-staging.allaboard.fr`
- [x] API Phase 2 vars (`DATABASE_URL`, `JWT_SECRET`, `DEV_SEED_PASSWORD`, `APP_ENV=staging`) — 2026-05-29; no `MVP_LOGIN_PASSWORD`
- [x] Internal Web `API_URL` → staging API consistent
- [x] ADR 0003 code deployed (PR #63 + #74, commit `d8e2372` — 2026-05-29)
- [x] ADR 0003 HTTPS smoke: `SMOKE_LOGIN_EMAIL=bob@dev.local` + `SMOKE_LOGIN_PASSWORD` (Dokploy seed) — login, create, detail OK (2026-05-29)
- [x] No secrets committed in the repository

## Quality

- [x] `pnpm test:e2e` (Playwright) OK on critical path — CI job `e2e`, PR #52
- [x] [Integration guide](../guides/web-api-integration.md) journal up to date

## Chat media storage (Cloudflare R2)

Setup and checks: [message-media-storage.md](message-media-storage.md#cloudflare-r2-deployed-environments). Buckets in the EU jurisdiction, one bucket and one scoped token per environment, keys in Vaultwarden.

- [x] dev: bucket `allaboard-media-dev` and token created; `MESSAGE_MEDIA_STORAGE=s3` + `S3_*` set on the dev API; deploy log shows `s3 bucket allaboard-media-dev reachable`; voice and camera messages play from another account and survive a redeploy
- [x] staging: same with `allaboard-media-staging` on the staging API (promotion #202; deploy log 2026-11-25, manual checks confirmed 2026-12-18: narrated screen recording, live annotations, upload above 50 MB)

- [ ] dev: `AVATAR_PUBLIC_BASE_URL=https://api-dev.allaboard.fr/uploads/avatars` set on the API; deploy log shows `avatars: upload on`; a photo added on `/profile` shows on the public profile and survives a redeploy
- [x] staging: same with `https://api-staging.allaboard.fr/uploads/avatars`, set before the promotion ([#316](https://github.com/AllAboard-THP/All-Aboard/pull/316)). Deploy log 2026-12-28; a profile photo and a project cover checked by hand the same day. Not checked after a redeploy yet

## AI help for the project form

Setup: [dokploy-instance.md](dokploy-instance.md#agent-dev-and-staging). Without it, the form has no button and the rest works.

- [x] dev: key on the Agent, `AGENT_URL` on the API; a suggestion asked from the form (2026-12-28)
- [x] staging: `ANTHROPIC_API_KEY` on the Agent, from a workspace of its own with a monthly spend limit; `AGENT_URL=http://allaboard-agent-staging-4kg7be:4100` on the API; both set before the promotion
- [x] staging, after the promotion ([#316](https://github.com/AllAboard-THP/All-Aboard/pull/316)): the Agent logs `agent listening`, and a suggestion asked from the form logs `project suggestion ok` (2026-12-28)

## Verified GitHub repositories (optional)

Setup: [environment-variables.md](environment-variables.md#github). Without it, everything about it stays hidden.

- [ ] staging: an OAuth app of its own, with `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `OAUTH_GITHUB_CALLBACK_URL=https://staging.allaboard.fr/api/me/github/callback` and `WEB_APP_URL=https://staging.allaboard.fr` on the API; deploy log shows `github: repository checks on`

**Before promoting to production (`main`) — blocking:** set `AVATAR_PUBLIC_BASE_URL=https://api.allaboard.fr/uploads/avatars`, create `allaboard-media-prod` (EU) and its token, set the variables on the production API before the merge, then run the same checks on `allaboard.fr`. Without it, production chat media lives on the container disk and is lost on every redeploy.

**Legal pages, before `main` too — blocking.** The texts are in `packages/ui/src/patterns/fixtures/legacy-legal-content.ts`.

- [ ] `PUBLISHER` filled in, in French and English: today the page says that the identity comes before the opening
- [ ] `contact@allaboard.fr` exists, and someone reads it: requests about personal data must be answered within one month
- [ ] A tested way to delete a member. Deleting the row in `users` is not enough: replies, likes and bookmarks stay (checked 2027-01-02 on demo data), while the privacy policy says that everything goes
- [ ] Backups kept 30 days at most, as the privacy policy says
- [ ] Accounts without a sign-in for 2 years are deleted: a yearly task, first due two years after the opening. Passkeys have `last_used_at`; a sign-in with Google leaves no date yet
