# Web, API & data integration (SSR, env, TanStack Query)

**Canonical reference** for `apps/web` ↔ `apps/api` coupling: environment variables, `GET /feed` contract, code paths, smoke journal, Dokploy feed checklist. Phase **timeline:** [README.md](../README.md). Documentation **index:** [INDEX.md](../INDEX.md). **Instance facts** (domains, internal `API_URL`): [deployment/dokploy-instance.md](../deployment/dokploy-instance.md).

**Last updated:** 2026-10-07. **Decision:** **Option B** — TanStack foundation shipped with SSR feed; client home feed + invalidation delivered (see *Journal*). **Phase 2 (repo MVP):** Postgres + real `GET /feed`, `POST /help-requests`, JWT + BFF auth, MOC stubs (duplicate, Rubberduck) — [ADR 0001](../adr/0001-authentication-strategy.md). **Bob journey (dev):** shipped on `Dev` + Dokploy dev (PR #50–#52); housekeeping validated 2026-05-25 — [staging promotion checklist](../deployment/staging-promotion-checklist.md). **Rails API parity (phases 1–7):** progressive `apps/thp-final` → Fastify alignment — hub [api-rails-parity](../tasks/api-rails-parity/README.md), [§ Rails parity](#rails-parity-thp-final--api); current OpenAPI **0.10.0**.

---

## Before opening a PR

1. TanStack foundation: `providers.tsx` + `layout` when touching SSR feed.
2. Consistent local `API_URL`; no secrets; keep [.env.example](../.env.example) updated for new variables.
3. API reachable on the expected port for SSR.
4. Client fetch: **BFF** `GET /api/feed` (implemented) avoids CORS and `NEXT_PUBLIC_API_URL` for this flow.
5. `GET /feed` contract: types + tests updated in the same change.

---

## Documentation deliverables (Phase 1–3 home — completed 2026-05-12)

SSR feed, Query foundation, Dokploy dev merge, `useQuery` + `invalidateQueries` on `['feed']`, BFF `/api/feed`, tests and deployment matrix/README — see *Journal* for smoke runs.

### Journal (smoke / deployment)

| Date | Environment | Note |
|------|-------------|------|
| 2026-05-12 | CI / local | `pnpm turbo run lint typecheck test build --filter=web --filter=api --filter=@allaboard/types` OK on branch `feat/phase1-web-api-feed`. |
| 2026-05-12 | Dokploy **dev** (post-merge PR #9) | Web + API deployed; HTTP: `https://dev.allaboard.fr`, `https://api-dev.allaboard.fr/feed`, `https://dev.allaboard.fr/api/feed`. |
| 2026-05-12 | Doc / code | Phase 3: `invalidateQueries` + tests; docs aligned. |
| 2026-05-12 | Dokploy **dev** (post-merge PR #10) | Browser smoke: SSR + client `useQuery` + **Refresh** OK. LocatorJS log = browser extension, not app. |
| 2026-05-14 | CI / local | Phase 2 MVP: Drizzle + Postgres (`DATABASE_URL`), API startup migrations, JWT (`JWT_SECRET`, `MVP_LOGIN_PASSWORD`), BFF `/api/auth/login` + `/api/help-requests`, page `/help/new`; CI: Postgres service + `pnpm --filter api run db:migrate` before tests; `docker-compose.yml` for local Postgres. |
| 2026-05-19 | CI / local | Phase 2 additions: extended API/BFF tests, HTTP contracts documented below, `pnpm smoke:dev` ([scripts/smoke-dev.sh](../scripts/smoke-dev.sh)). Dokploy dev HTTPS smoke: see [deployment/runbooks/dev-phase2.md](../deployment/runbooks/dev-phase2.md). |
| 2026-05-20 | Dokploy **dev** (Phase 2) | API vars (`DATABASE_URL`, `JWT_SECRET`, `MVP_LOGIN_PASSWORD`, `PORT`, `NODE_ENV`); API redeploy; `pnpm smoke:dev` OK; `/help/new` + SSR feed (`https://dev.allaboard.fr`) OK. ADR [0001](../adr/0001-authentication-strategy.md) accepted ([#18](https://github.com/AllAboard-THP/All-Aboard/issues/18)). |
| 2026-05-21 | Dokploy **dev** (Sprint 0) | Local rebase on `origin/Dev`; `pnpm smoke:dev` replayed OK (`/health`, `/feed`, BFF `/api/feed`); closed ops [#33](https://github.com/AllAboard-THP/All-Aboard/issues/33), [#34](https://github.com/AllAboard-THP/All-Aboard/issues/34), backend epic [#16](https://github.com/AllAboard-THP/All-Aboard/issues/16). |
| 2026-05-21 | CI / local | MOC journey: `GET /help-requests/:id`, `GET /mentor/feed`, `GET /auth/me`; pages `/requests/[id]`, `/mentor`; TanStack create mutation + detail query; smoke `GET /help-requests/:id`; Playwright e2e foundation; [ADR 0003](../adr/0003-authentication-users-production.md) proposed; [staging checklist](../deployment/staging-promotion-checklist.md). |
| 2026-05-24 | CI / local | Full Playwright e2e (#35): feed + create → detail scenarios; CI job `e2e` (paths-filter `apps/web`); `pnpm test:e2e` script. Closed frontend epic [#15](https://github.com/AllAboard-THP/All-Aboard/issues/15). |
| 2026-05-25 | Dokploy **dev** + CI | MVP dev housekeeping: `pnpm smoke:dev` OK (health, feed, BFF `/api/feed`); auth smoke + `GET /help-requests/:id` when `MVP_LOGIN_PASSWORD` aligned in Dokploy ([runbook](../deployment/runbooks/dev-phase2.md)); local `pnpm verify:commit` OK; Bob journey validated (code PR #51, e2e CI PR #52); [staging checklist](../deployment/staging-promotion-checklist.md) dev section checked. |
| 2026-05-25 | Dokploy **staging** (ops #32) | Staging env confirmed (MCP); API Phase 2 vars set; code promotion PR [#54](https://github.com/AllAboard-THP/All-Aboard/pull/54) `Dev`→`staging`; post-merge HTTPS staging smoke — [staging runbook](../deployment/runbooks/staging-phase2.md). |
| 2026-05-27 | Dokploy **staging** (close #32 / #17) | PR #54 merged; API deploy OK; manual Web redeploy (auto build failed 2026-05-26); `pnpm smoke:dev` OK (health, feed UUID, BFF `/api/feed`, auth + create + `GET /help-requests/:id`); Bob browser journey OK (`/`, `/help/new`, 409, `/mentor` alice) — [runbook](../deployment/runbooks/staging-phase2.md), [checklist](../deployment/staging-promotion-checklist.md). |
| 2026-05-28 | **ADR 0003** code | `users` table, login `{ email, password }` (argon2 hash), seed `bob@dev.local` / `alice@dev.local` via `DEV_SEED_PASSWORD`; `MVP_LOGIN_PASSWORD` dev/CI only; smoke `SMOKE_LOGIN_EMAIL` + `SMOKE_LOGIN_PASSWORD`. Staging ops: remove `MVP_LOGIN_PASSWORD` after Dokploy seed. |
| 2026-05-29 | Dokploy **staging** (ADR 0003 ops) | PR #63 + #74 merged; `MVP_LOGIN_PASSWORD` removed; users seeded at boot; full HTTPS smoke (`bob@dev.local`, create, detail); `/help/new` browser journey OK; Swagger crash fix (`openapi.yaml` in Docker image). |
| 2026-06-04 | **Rails API parity P1–P2** code | Migrations `0005` / `0006`; enriched `GET /feed` (filters, pagination, widgets); `GET /subjects`; PATCH request + help-mentor; likes/bookmarks + `/me/*` + responses CRUD; OpenAPI ≥ 0.3.0; docs [phase1](../tasks/api-rails-parity-phase1/README.md), [phase2](../tasks/api-rails-parity-phase2/README.md), [MOC](../product/user-journeys.md). `pnpm smoke:dev` unchanged (minimal `items` contract). |
| 2026-06-04 | **Full Rails API parity** doc | Hub [api-rails-parity](../tasks/api-rails-parity/README.md); phases 3–6 + lots A / 5b / 7 documented; index [tasks/README](../tasks/README.md), [MOC](../product/user-journeys.md), [INDEX](../INDEX.md). |
| 2026-06-04 | **Rails parity lots A / 5b / 7** code (PR #104) | Migration `0011` soft delete; `DELETE /help-requests/:id`; `POST /mentor/resources/:id/reject`; WS `GET /conversations/:id/ws`; `POST /help-requests/suggest-tags`; outbox + `ai_summary` worker; OpenAPI **0.10.0**. |
| 2026-10-07 | Dokploy **Pretorya** (Phase 6 doc) | Canonical instance is org Pretorya (`app.dokploy.com`). MCP `user-dokploy-mcp` verified on that API. Internal `API_URL` names in [dokploy-instance.md](../deployment/dokploy-instance.md). [phase6](../deployment/migration-pretorya/phase6-runbook.md). |
| 2026-10-07 | Cloudflare tunnel **Mestryx** deleted | Tunnel `dockploy Mestryx` removed after cutover. Public hostnames stay on `allaboard-pretorya`. `dev`, apex, and `api` `/health` returned 200. |
| 2026-10-07 | Pretorya **secret rotation** | Rotated Postgres passwords, `DATABASE_URL`, and `JWT_SECRET` on dev, staging, and production; `MVP_LOGIN_PASSWORD` (dev) and `DEV_SEED_PASSWORD` (staging). Rails `DATABASE_URL` rotated; `RAILS_MASTER_KEY` unchanged. `pnpm smoke:dev` OK after rotation. Values are not in Git. |

---

## Principles (reminder)

1. Stable `/feed` contract: `packages/types`, defensive parsing on web.
2. **SSR** via internal `API_URL` for initial feed data.
3. **TanStack**: client refresh / invalidation; initial feed stays SSR.
4. Do not mix URL contexts (table below).

---

## Environment variables

| Variable | Where | Role |
|----------|-------|------|
| `API_URL` | Next server only | **Internal** base URL to Dokploy API (e.g. `http://<api-service-name>:4000`). No `NEXT_PUBLIC_`. |
| `NEXT_PUBLIC_API_URL` | Client | HTTPS origin when the **browser** calls the API directly. **Not used** for current feed (BFF same-origin). |
| `DATABASE_URL` | API | Postgres connection (Drizzle). Without it: `GET /feed` → 503, no persistence. |
| `JWT_SECRET` | API | JWT signing (min. 32 chars in prod). See [ADR 0001](../adr/0001-authentication-strategy.md). |
| `DEV_SEED_PASSWORD` | API | Password for all seed accounts (`bob@dev.local`, `alice@dev.local`, … see [dev-seed.md](dev-seed.md); [ADR 0003](../adr/0003-authentication-users-production.md)). Used by `db:migrate` / `db:seed`. |
| `MVP_LOGIN_PASSWORD` | API | **Dev/CI only**: seed alias + login fallback without DB. **Forbidden** on staging/prod (`APP_ENV`). |
| `MVP_MENTOR_USER_IDS` | API | MVP fallback only (mentor role when no DB). Obsolete when `users` is seeded. |
| `CORS_ALLOWED_ORIGINS` | API Fastify | Comma-separated origins: when set, `@fastify/cors` is registered (`credentials: true`). **N/A** while the browser does not call the API directly (BFF). |
| `OPENAPI_DOCS` | API | Explicit override for Swagger UI (`true` / `false`). Default: docs enabled when `APP_ENV` ≠ `production`. Spec: [`apps/api/openapi.yaml`](../apps/api/openapi.yaml), UI: `GET /docs`. |

Instance reference: [deployment/dokploy-instance.md](../deployment/dokploy-instance.md). Per-service tables: [deployment/environment-variables.md](../deployment/environment-variables.md).

---

## API contracts (`apps/api`)

Type source of truth: [packages/types/src/index.ts](../packages/types/src/index.ts). OpenAPI 3.1 spec: [apps/api/openapi.yaml](../apps/api/openapi.yaml) (Swagger UI `GET /docs` in dev/staging — [issue #49](https://github.com/AllAboard-THP/All-Aboard/issues/49)). Implementation: [apps/api/src/app.ts](../apps/api/src/app.ts). Auth: [ADR 0001](../adr/0001-authentication-strategy.md).

### Common error codes (JSON body)

| `error` | Typical HTTP | Meaning |
|---------|--------------|---------|
| `invalid_body` | 400 | Invalid JSON body or outside Zod schema |
| `unauthorized` | 401 | JWT missing or invalid (`POST /help-requests`) |
| `invalid_credentials` | 401 | Incorrect login password |
| `duplicate` | 409 | Title already exists (`existingId` present) |
| `not_found` | 404 | Request not found, or id that is not a UUID (`GET /help-requests/:id`) |
| `database_unavailable` | 503 | `DATABASE_URL` missing or DB unreachable |
| `login_not_configured` | 503 | Login unavailable (no DB + no dev fallback) |
| `insert_failed` | 500 | Insert failed (rare) |
| `internal_error` | 500 | Unexpected error; details are in the API log only |

### `GET /health`

- **200**: `{ "status": "ok" }` — Dokploy healthcheck / smoke.

### `GET /feed`

- **Query** (all optional): `type` (`requests` by default, `all` or `projects`), `subject` (subject slug), `tag`, `state` (`open`, `unanswered`, `urgent`, `resolved`; the first three are open requests, another value is ignored), `q` (title, body and tags; title/summary for projects), `page`, `limit` (max 100), `include=widgets` → `widgets.unanswered` (`open` requests with no response).
- **200**: `FeedResponse` — `{ "items": HelpRequest[], "pagination": { page, limit, total }, "widgets"?: { "unanswered": HelpRequest[] } }`.
- **Projects** ([slice 18](../product/projects.md#slice-18--projects-in-the-feed-built)): with `type=all` or `projects`, the answer gains `projects`: `{ project: { id, title, skills, voteCount, lookingForHelp, openSpots }, news: { kind, text, date, person } }[]`, one line per project for its latest news (`created`, `spot` or `update`). A page is cut from requests and projects sorted together: the site puts them back in order with `createdAt` and `news.date` (`lib/feed-entries.ts`). `total` counts both. `subject`, `tag` and `state` give requests only, without `projects`. The `/feed` page asks for `type=all`; its address only says `requests` or `projects`.
- **HelpRequest** (base + optional Phase 1 fields): `id`, `title`, `authorId`, `createdAt`; `tags?`; `body?`, `codeSnippet?`, `codeLanguage?`, `urgent?`, `status?`, `mentorHelpRequested?`, `subjectId?`, `subject?`, `educationLevel?`, `likesCount?`, `responsesCount?`, `bookmarksCount?`, `updatedAt?`; `project?` `{ id, title }` (project the request is for, also on `GET /help-requests/:id`; absent once deleted).
- **Author rights:** a member owns a request, response, like or bookmark only when the row holds their account id. Never compare an email or the part before `@`: sign-up does not verify the address. Migration `0049` gave the rows written before 15 June 2026 to their account. A row without a known account stays readable, and only an admin can edit or delete the request.
- **503**: `{ "error": "database_unavailable" }`
- Public (no JWT).

Minimal example (smoke retrocompat):

```json
{ "items": [{ "id": "uuid", "title": "…", "authorId": "uuid", "createdAt": "2026-05-19T12:00:00.000Z", "tags": ["rails"] }], "pagination": { "page": 1, "limit": 20, "total": 1 } }
```

Detailed doc: [tasks/api-rails-parity-phase1/README.md](../tasks/api-rails-parity-phase1/README.md).

### `POST /auth/login`

- **Body:** `{ "email": string, "password": string }` (see [ADR 0003](../adr/0003-authentication-users-production.md)). Legacy dev alias: `{ "userId": "bob"|"alice", "password" }` when MVP fallback is active.
- **200**: `{ "ok": true, "userId": string, "role": "student" | "mentor" }` + httpOnly cookie `access_token` (JWT `sub` = email, `role` from `users`).
- **Role changes apply at once:** on every authenticated request, the API reads the role from `users` and ignores the token's `role` claim. A promotion or a demotion needs no new login.
- **400**: `{ "error": "invalid_body" }`
- **401**: `{ "error": "invalid_credentials" }`
- **403**: `{ "error": "password_auth_disabled" }` in production, here and on `POST /auth/register`: members use a passkey or Google ([ADR 0006](../adr/0006-authentication-passkeys.md)). `APP_ENV` decides ([variables](../deployment/environment-variables.md#common-variables-all-node-services)).
- **503**: `{ "error": "login_not_configured" }`

### `GET /auth/me`

- **Auth:** `Authorization: Bearer <jwt>`.
- **200**: `{ "userId": string, "role": "student" | "mentor" }`.
- **401**: `{ "error": "unauthorized" }`.

### `GET /help-requests/:id`

- **200**: `HelpRequestDetailResponse` — `{ "item": HelpRequest, "responses": Response[] }` (chronological order).
- **404**: `{ "error": "not_found" }`
- **503**: `{ "error": "database_unavailable" }`
- Public (no JWT).

### `POST /help-requests/:id/responses`

- **Auth:** `Authorization: Bearer <jwt>`.
- **Body:** `CreateResponseBody` — `{ "body": string }` (1–10,000 characters).
- **201**: `CreateResponseResponse` — `{ "item": Response }`.
- **400** / **401** / **404** / **503**: see table above.
- **404** `not_found` too when the request is deleted or held by moderation, for everyone.

### `GET /mentor/feed`

- **200**: `{ "items": HelpRequest[] }` — **open** requests with **at least one tag** or `mentorHelpRequested=true` (compat #82 / Phase 1). Resolved, deleted and moderated requests are left out, here and in the queue of `GET /mentor/dashboard`; replies under moderation are not counted.
- **503**: `{ "error": "database_unavailable" }`
- Mentor JWT (UI guard on Web via `/api/auth/me`).

### `GET /subjects` · `GET /subjects/:slug`

- **200**: catalogue or subject detail (`Subject`, `postsCount`) — public. See [phase1](../tasks/api-rails-parity-phase1/README.md).

### `PATCH /help-requests/:id` · `POST /help-requests/:id/help-mentor`

- **PATCH** (author JWT): `UpdateHelpRequestBody` — partial fields + `status` (`open` | `resolved`).
- **POST help-mentor** (JWT): **200** — `mentorHelpRequested=true`.
- **403** / **404**: invalid author or missing resource.

### `PUT` / `DELETE /help-requests/:id/helpful-response`

- **Auth:** JWT of the author of the request, nobody else ([help-requests.md](../product/help-requests.md#the-reply-that-helped)).
- **PUT** `{ responseId }`: **200** `UpdateHelpRequestResponse`. One reply per request: another choice replaces it. The request becomes `resolved`. **400** `own_response`; **404** `not_found`, `response_not_found` (unknown, on another request, or under moderation).
- **DELETE**: **204**. The request stays resolved. `PATCH` with `status: "open"` also takes the mark off.
- `GET /help-requests/:id` marks the reply with `helpful: true`. The certification filter of mentors never hides it, nor the replies of the mentor who asks.

### `POST /help-requests/:id/likes` · `POST /help-requests/:id/bookmarks`

- **Auth:** JWT.
- **200**: toggle — `ToggleLikeResponse` / `ToggleBookmarkResponse` (`liked`/`bookmarked`, counters).
- **404** `not_found`: unknown, deleted or held by moderation, for everyone.
- See [phase2](../tasks/api-rails-parity-phase2/README.md).

### `GET /help-requests/similar?title=`

- Public. **200**: `SimilarHelpRequestsResponse` — `{ items: { id, title, status, responsesCount, createdAt, helpful? }[] }`, three at most, solutions first. `helpful` is the reply that helped: `{ excerpt, hasCode, authorName? }`, left out when moderation holds it. **400** `invalid_query` without a title, or above 500 characters.
- The form of a new request calls it while the title is typed. Empty is the usual answer. Rules: [help-requests.md](../product/help-requests.md#already-asked). OpenAPI 0.62.0.
- It reads `help_requests.similar_vector`, a column that Postgres fills by itself (migration `0062`).

### `GET /me/help-suggestions`

- **Auth:** JWT. `page`, `limit` (15 by default, 50 at most).
- **200**: `HelpSuggestionsResponse` — `{ items: { request, topics }[], pagination, topics }`. Open requests that match the skills and subjects known about the member; `items[].topics` says why, `topics` lists everything looked at, empty when nothing is known. Rules: [help-requests.md](../product/help-requests.md#you-can-help-here). No table: computed on each read.

### `GET /me/help-requests` · `GET /me/bookmarks`

- **Auth:** JWT (`sub` = user email).
- **200**: `{ "items": HelpRequest[] }`. The bookmarks leave out requests that are deleted or held by moderation.

### `PATCH` / `DELETE /help-requests/:id/responses/:responseId`

- **Auth:** JWT response author.
- **PATCH**: `UpdateResponseBody`; **DELETE**: **204** + decrement `responses_count`.

### `POST /help-requests`

- **Auth:** `Authorization: Bearer <jwt>` header (BFF reads `access_token` cookie on Next and forwards Bearer).
- **Body:** `CreateHelpRequestBody` — `{ "title": string, "tags"?: string[], "body"?, "codeSnippet"?, "codeLanguage"?, "subjectId"?, "urgent"?, "educationLevel"?, "projectId"? }` (`title` 1–500 chars; only `title` required — retrocompat).
- **201**: `CreateHelpRequestResponse` — `{ "item": HelpRequest, "hints"?: { "rubberduckEligible": true } }`  
  - `hints.rubberduckEligible`: MOC stub when the title has **≤ 6 words** and the request has neither a description nor code; absent otherwise.
- **400** / **401** / **503**: see table above. With `projectId`: **400** `invalid_project` (unknown or deleted), **403** `project_not_owned` (not the owner nor a co-contributor, admins included).
- **409**: `{ "error": "duplicate", "existingId": string }` (whitespace / case normalization on title). Deleted requests do not count, nor do those under moderation, except for their author.

### Missions (#193, ADR 0010)

Product: [missions.md](../product/missions.md). Decisions: [ADR 0010](../adr/0010-experience-certifications-missions.md). Full schemas: `apps/api/openapi.yaml`, tag `missions`. Types: `@allaboard/types` (`Mission`, `MissionApplication`, `ExperienceCertification`…).

| Route | Who | Notes |
| --- | --- | --- |
| `GET /missions?kind=&status=&skill=&where=` | Signed in | Default status `open` + `in_progress`, without those past their last day; `status=completed` includes them; `status=all` hides only `cancelled`; `skill` = slug or id; `where=remote` keeps fully remote ones. Hidden missions are never listed |
| `GET /missions/:id` | Public | With a session, `viewerApplication`, and `viewerProofs` for a member who can apply (what the author will see); an invalid token is ignored. `applicationCount` for the author only, here and in the lists. Includes `applicationsOpen` and `applicationsClosedReason?` (`started`, `closed`, `full`, `ended`, `deadline`), and `workMode?`, `city?`, `workload?`, `applyBy?`, absent on older missions. Hidden: **404**, except for its author and admins, who read `hidden: true` |
| `POST /missions` | Mentor or admin | **400** `city_required` (`workMode` `on_site` or `hybrid` without `city`), `deadline_after_end` (`applyBy` after `endsAt`), also on `PATCH`; **403** `mentor_only`; **422** `content_rejected`; **429** after 10 per day |
| `PATCH /missions/:id` | Author | **409** `mission_closed`, `places_below_accepted`; `status` closes or cancels, for good, and tells the pending applicants and the participants without a validation |
| `DELETE /missions/:id` | Author | **409** `mission_has_certifications` once a validation exists, `mission_has_participants` while someone is accepted: cancel it instead |
| `POST /missions/:id/applications` | Anyone but the author | **409** `mission_not_open`, `mission_full`, `mission_ended`, `mission_deadline_passed`, `already_applied`, `invitation_pending` (they are invited: join instead); **403** `blocked`; a withdrawn application can be sent again |
| `DELETE /missions/:id/applications/mine` | Applicant | **409** `already_validated`. When they were accepted, the author is told and keeps the application on their board, with `leftAt` |
| `POST /missions/:id/applications/:applicationId/decision` | Author | `{ decision: "accepted" \| "rejected" }`; **409** `mission_full`, `mission_hidden` |
| `PATCH /missions/:id/applications/:applicationId` | Accepted applicant | `{ deliverableUrl: string \| null }` (https) |
| `POST /missions/:id/applications/:applicationId/validate` | Author | Optional `comment` (280); **409** `application_not_accepted`, `mission_cancelled` (cancelled without deliverable), `mission_hidden`, `already_validated`; writes `experience.attested` |
| `DELETE /missions/:id/applications/:applicationId/validation` | Author | Postgres only; stays on-chain once published |
| `GET /me/missions` | Signed in | Dashboard board: each mission with its applications (withdrawn ones left out, except a participant who left: `status: "withdrawn"` with `leftAt`). On `open` and `in_progress` missions, each application has `proofs` (`MissionProofs`): peer +1s, project vouches and validated missions for each wanted skill, never added together, no score. `answers` tells the author, and nobody else, why their answer time shows or not: `{ received, answered, days?, shown, toAnswer? }`. Missions where something waits for the author come first |
| `GET /me/mission-applications` | Signed in | Dashboard: the viewer's applications, with `unseen: true` on an answer, a validation or the end of a mission they have not read |
| `POST /me/mission-applications/seen` | Signed in | Marks these answers as read. **204** |
| `POST /missions/:id/applications/decline-pending` | Author | Every application still pending becomes `rejected`, with the usual push. `{ declined: number }`, 0 the second time |
| `GET /missions/:id/invitations` | Author, admin | `{ items, candidates, blocker? }`. `candidates` (author only): people accepted in another mission of the author, latest first, 50 at most, with that mission and `validated`. `blocker`: `mission_hidden`, `mission_closed`, `mission_ended`, `mission_full` |
| `POST /missions/:id/invitations` | Author | `{ userId }`. **204**; **403** `blocked`, `not_a_past_participant`; **409** `person_already_applied`, `already_invited`, `mission_invitation_declined`, or a `blocker`; **429** after 20 in 24 hours |
| `DELETE /missions/:id/invitations/:userId` | Author | Takes a pending one back. **204**; **409** `invitation_not_pending` |
| `PATCH /missions/:id/invitations/mine` | Invited person | `{ status: "accepted" \| "declined" }`. Accepting makes them a participant at once. **204**; **409** `invitation_not_pending`, or a `blocker` |
| `GET /me/mission-invitations` | Signed in | The ones the viewer can still accept: `{ items: { mission, invitedAt }[] }` |
| `GET /users/:id/missions` | Public | Profile "Missions posted" card: `{ record, items }`, the 5 latest without the cancelled and hidden ones. `record` (`MissionAuthorRecord`, also `authorRecord` on `GET /missions/:id`): `completedMissions`, `validatedPeople`, and `answerDays?`, left out without a reason when it is not shown |
| `GET /me/mission-alerts` | Signed in | Skills the viewer wants to hear about, theirs only: `{ items: Skill[] }` |
| `PUT` / `DELETE /me/mission-alerts/:skillId` | Signed in | On, off. **204**, also the second time; **404** `skill_not_found` |
| `POST /me/mission-alerts/seen` | Signed in | The list was opened: nothing is new any more. **204** |
| `GET /missions/alert-reach?skillIds=a,b` | Mentor or admin | `{ members? }`: members with an alert on one of these skills, each one once, left out below 5. **400** `invalid_query` over 10 ids; **403** `mentor_only` |
| `GET /users/:id/experiences` | Public | Profile "Experience" card, with `proof` once published. A hidden mission has only `kind` and `hidden: true` |
| `PUT`, `DELETE /admin/missions/:id/hidden` | Admin | Hide a mission, show it again. **204**; **404** `mission_not_found` |

Application messages are only returned to the mission's author and to the applicant.

`GET /me/badges` counts `missionApplications` (the author can still accept them), `missionDeliverables` (not validated yet), `missionAnswers` (answers, validations and ended missions not read by the applicant) `missionInvitations` (missions the viewer is invited to and can still join) and `missionAlerts` (new missions that match an alert, still open to the viewer; the same ones have `isNew: true` on `GET /missions`). The sidebar shows their sum on "Missions".

### Projects (slices 1–4)

Product: [projects.md](../product/projects.md). Full schemas: `apps/api/openapi.yaml`, tag `projects`. Types: `@allaboard/types` (`Project`, `CreateProjectBody`…). OpenAPI 0.47.0. Single project pages are public (slice 5); the hub lists them (slice 6); a +1 can vouch for skills (slice 7); the owner can ask for help from the project (slice 8, `POST /help-requests` with `projectId`). With member signing on, a +1 is also a deposit from the voter's account on `(owner) contributedTo (project)`, and one more per co-contributor it supports, on their own claim ([ADR 0011 §2c](../adr/0011-member-smart-accounts.md)); `INTUITION_PROJECT_VOTES_ENABLED=false` keeps it in Postgres only.

| Route | Who | Notes |
| --- | --- | --- |
| `GET /projects?sort=&skill=&help=&spots=&page=` | Signed in | Hub, 24 per page: `sort=recent` (default) or `top` (most active +1s, then newest); `skill` = slug or id (unknown: empty list); `help=1` = only projects looking for help; `spots=1` = only projects with an open spot, `skill` being then a skill **wanted by these spots** instead of one of the project; returns `{ items, page, hasMore }`. **400** `invalid_query` |
| `POST /projects` | Signed in | `title` (3–120), `summary` (10–280), optional `bodyMarkdown` (20,000), `githubRepoUrl` (GitHub repository only), `demoUrl` (`https`, 300 characters, public host name; never opened by the API; **400** `invalid_demo_url`), `coverAlt` (140, moderated), `skillIds`, `readmeImported` (sets `readmeImportedAt`); **422** `content_rejected`; **429** after 10 per day |
| `GET /projects/readme?repo=` | Signed in | README of a public repository, relative links made absolute; nothing saved. **400** `invalid_repo`, **404** `readme_not_found`, **422** `readme_too_large`, **429** `rate_limited` (30 per hour) or `github_rate_limited`, **502** `github_unavailable` |
| `GET /projects/suggestions` | Signed in | `{ available }`: whether the form can offer the AI help. True when the Agent answers and has a key, checked at most once a minute |
| `POST /projects/suggestions` | Signed in | `{ text, locale }`, 100–20,000 characters → `{ summary, skillIds }`, `summary` null when the text says too little. The text goes to Claude through the Agent; nothing saved. **400** `invalid_body`; **429** `rate_limited` (10 per member and 500 for the site a day); **503** `suggestions_unavailable` |
| `GET /projects/:id` | Public | Viewer fields only with a valid session; an invalid token is ignored. `contributors`: who accepted, in every project read, each with their own `proof` once a +1 included them; `newContributors`: who joined through a spot and is not credited yet, in every project read too; `spots`: open spots, with the viewer's own application; `openSpots`: the same ones in short (`id`, `title`, `skills`), in every project read, none when the team is full; `updates`: what the team wrote, newest first, 20 at most; `viewerInvitation` for the invited member. `helpRequests`: open help requests of less than 30 days, 5 at most. **404** `project_not_found` once deleted |
| `PATCH /projects/:id` | Owner | `null` or empty clears `bodyMarkdown`, `githubRepoUrl`, `demoUrl` and `coverAlt`; `skillIds` replaces the list |
| `DELETE /projects/:id` | Owner or admin | Soft delete (`deleted_at`); closes the open reports about it and deletes its cover files |
| `PUT /projects/:id/vote` | Anyone but the owner and co-contributors | +1 for the owner and the co-contributors of that moment. Optional body: `skillIds` (skills of the project the voter vouches for; replaces the list; omitted keeps it), `includeTeam: true` (adds to an active +1 who joined since). Same +1, skills and team changes nothing. **400** `self_vote`, `skill_not_on_project`; **429** `rate_limited` (20 actions per day: +1, skill change, team included, withdrawal). Returns `{ voteCount, viewerHasVoted, viewerVoteSignature?, skillVouches, viewerVouchedSkillIds, viewerVoteMissingIds }`. Writes `project_vote.changed`; queues one deposit per person, the project's terms at its first +1, and a co-contributor's claim at the first +1 that includes them (10 per project at most) |
| `DELETE /projects/:id/vote` | Voter | **404** `vote_not_found` |
| `GET /projects/:id/contributors` | Owner or admin | Team and invitations: `{ items: { person, status, invitedAt }[], seats: { taken, max } }`; `status` = `accepted`, `pending`, `expired`, `declined`, `left` |
| `POST /projects/:id/contributors` | Owner | `{ userId }` invites a member. **400** `self_invite`; **403** `forbidden`, `blocked`; **404** `user_not_found`; **409** `already_invited`, `already_contributor`, `team_full` (5, live invitations included), `invitation_declined` (declined or left less than 30 days ago); **429** `rate_limited` (10 per day, all projects) |
| `PATCH /projects/:id/contributors/me` | The member | `{ status: "accepted" \| "declined" \| "left" }`, with `skillIds` (skills they worked with) when accepting, or `{ skillIds }` alone once on the team. **400** `skill_not_on_project`. Accepting withdraws their +1; leaving unlinks their help requests. **409** `invitation_not_pending`, `not_contributor` |
| `DELETE /projects/:id/contributors/:userId` | Owner or admin | Cancels the invitation, or removes the co-contributor. **404** `contributor_not_found` |
| `PATCH /projects/:id/contributors/:userId` | Owner | `{ confirmed: true }`: someone who joined through a spot has contributed. From then on +1s include them, and the project shows on their profile. **404** `contributor_not_found` |
| `POST /projects/:id/spots` | Owner | `{ title, description, skillIds? }` (3–80, 10–500, 5 skills of the catalogue). Shows for 30 days. **404** `skill_not_found`; **409** `too_many_spots` (3 open), `team_full` (no seat for one more); **422** `content_rejected`; **429** `rate_limited` (10 per day, all projects) |
| `PATCH /projects/:id/spots/:spotId` | Owner | The same fields, or `{ status: "open" \| "closed" }`. Closing it closes its applications. **404** `spot_not_found`; **409** `spot_filled` |
| `PUT /projects/:id/spots/:spotId/application` | Signed in, not on the team | `{ message }` (10–500), read by the owner only. **400** `own_project`; **403** `blocked`; **409** `spot_not_open`, `already_contributor`, `already_invited`, `already_applied`, `application_declined`; **422** `content_rejected`; **429** `rate_limited` (10 per day). `DELETE` withdraws it |
| `GET /projects/:id/applications` | Owner | Spots open, expired, or closed for less than 30 days, with the applications of the last 30 days |
| `PATCH /projects/:id/applications/:applicationId` | Owner | `{ status: "accepted" \| "declined" }`. Accepting adds the member to `newContributors`, withdraws their +1, fills the spot and closes the other applications to it. **409** `application_not_pending`, `team_full` |
| `GET /me/project-applications`, `POST /me/project-applications/seen` | Signed in | The viewer's applications and the answers of 30 days; takes the answers off `projectAnswers` in `GET /me/badges`. `projectApplications` there counts those waiting for the owner |
| `GET /me/project-invitations` | Signed in | Invitations waiting for an answer, with the project's skills and `viewerHasVoted`. Their count is `projectInvitations` in `GET /me/badges` |
| `PUT /projects/:id/cover` | Owner | The body is the picture (`image/jpeg`, `image/png`, `image/webp`), 5 MB at most, at least 800 × 450. Returns the project, with a new `cover.version`. **400** `invalid_image`, `image_too_small`; **413** `image_too_large`; **429** `rate_limited` (20 per hour) |
| `POST /projects/:id/updates` | Owner, confirmed co-contributors | `{ body }`, plain text, 10–500 characters, moderated. Shows on the project page and in the feed. **403** `forbidden`; **422** `content_rejected`; **429** after 3 per member a day, deleted ones included |
| `PATCH /projects/:id/updates/:updateId` | Its author, while on the team | `{ body }`. The date does not change; `editedAt` is set. **403** `forbidden`; **404** `update_not_found` |
| `DELETE /projects/:id/updates/:updateId` | Its author (even off the team), owner or admin | **204**. The text is erased; a report keeps the copy it took |
| `DELETE /projects/:id/cover` | Owner or admin | **204**, also without a cover. After an admin removal, the owner reads `coverRemovedByModeration` on `GET /projects/:id` until the next upload |
| `GET /projects/:id/cover/:version?format=` | Public | `page` (default, 1600 × 900 WebP), `thumb` (480 × 270 WebP), `share` (1200 × 630 JPEG). A replaced version answers **404** `cover_not_found`, except to admins while an open report names it |
| `POST /projects/:id/repository/check` | Owner or co-contributor | Asks GitHub now, for the whole team, and returns the project. **404** `repository_not_linked`; **429** `rate_limited` (10 per hour); **502** `github_unavailable`; **503** `github_not_configured` |
| `GET /me/github`, `PATCH`, `DELETE` | Signed in | `{ configured, account }`; `{ showOnProfile }`; disconnects and deletes the proofs |
| `GET /me/github/connect?returnTo=`, `GET /me/github/callback` | Signed in | Redirects, relayed by `/api/me/github/…` of the web app. Back with `?github=linked`, `denied`, `already_linked` or `failed` |
| `POST /projects/:id/reports` | Signed in, not on the team | `{ reason, details? }`, `reason` in `inappropriate`, `spam`, `not_theirs`, `other`. **403** `own_project`; **409** `already_reported` (one open report per member and project); **429** `rate_limited` (10 per day). The team is never told |
| `GET /admin/project-reports?status=open\|resolved\|dismissed\|all` | Admin | Open ones first. Reporter, project today (`deleted`), and `reported`: title, summary, demo link, `cover` (`{ version, current }`) and the 5 latest `updates` when it was reported. Their open count is `openProjectReports` in `GET /admin/dashboard` |
| `PATCH /admin/project-reports/:id` | Admin | `{ status, deleteProject?, removeCover? }`; the two actions only with `resolved`. `deleteProject` soft-deletes the project and closes its other open reports; `removeCover` takes the reported cover off. **409** `already_reported` when reopening one the member has replaced, `cover_changed` when the project shows another cover |
| `GET /users/:id/project-skill-vouches` | Public | "Recognised through their projects": `{ items: [{ skill, voters }] }`, distinct voters per skill, over the projects the member owns (every skill) or contributes to (skills they ticked, +1s that include them) |
| `GET /users/:id/projects` | Public | Profile "Projects" card: owned and contributed to, newest first. With the member's own session, also those they joined through a spot and are not credited for yet |

Web: `/projects` (title only for now), `/projects/new`, `/projects/[id]`, `/projects/[id]/edit`, and the `/p/[id]` alias (308 to the page). The page renders `bodyMarkdown` with `react-markdown` + `remark-gfm`, without raw HTML.

Every project read carries `repository` (what GitHub says of it) and `repoProof` (the badge of its owner), once checked in the background, and each of its `contributors` their own `repoProof`; the owner and the co-contributors also get `repoCheck` on `GET /projects/:id`, about their own proof. All of it is absent when the server has no GitHub app ([settings](../deployment/environment-variables.md#github)).

Covers go through the web app: `/api/projects/[id]/cover/[version]` relays the API, so they need no public API address. The page's `og:image` is the `share` format of the cover, or `/api/projects/[id]/share-image`, drawn by `next/og` from the title and the summary. Both are absolute, from `x-forwarded-host`, and always `https` for a public name: behind Cloudflare, `x-forwarded-proto` says `http`. The font of the drawn image has Latin letters only: `drawableText()` leaves the rest out, because `next/og` would otherwise ask Google Fonts and an emoji CDN for it.

### Video annotations (#197)

Product: [video-annotations.md](../product/video-annotations.md). Schemas: `apps/api/openapi.yaml` (0.13.0), tag `conversations`. Types: `@allaboard/types` (`MessageAnnotation`, `MessageAnnotationReply`, `ChatSocketEvent`…).

| Route | Who | Notes |
| --- | --- | --- |
| `GET /conversations/:id/messages/:messageId/annotations` | Participant | Sorted by `atMs`, with replies; `unreadCount` for the viewer |
| `POST /conversations/:id/messages/:messageId/annotations` | Participant | `{ atMs, rect?, body }`; **400** `not_a_video_message`, `invalid_timestamp`, `invalid_rect` |
| `PATCH /conversations/:id/messages/:messageId/annotations/read` | Participant | Read marker for the badge |
| `PATCH /annotations/:annotationId` | Author (`body`), participant (`resolved`) | **403** `not_author`; **409** `annotation_deleted` |
| `DELETE /annotations/:annotationId` | Author | Soft delete: `body` gone, marker and replies stay |
| `POST /annotations/:annotationId/replies` | Participant | **409** `annotation_deleted` |
| `PATCH` / `DELETE /annotation-replies/:replyId` | Author | Soft delete like annotations |

Outside the viewer's conversations, `/annotations/*` and `/annotation-replies/*` answer **404**. Video messages in `GET …/messages` carry `annotationCount` and `unreadAnnotationCount`. The conversation WebSocket also pushes `annotation.*` and `annotation_reply.*` events; clients ignore unknown `type` values.

Media limits now depend on `source`: `microphone` 5 min / 10 MB, `camera` 3 min / 50 MB, `screen` 5 min / 100 MB. The API multipart limit is 100 MB.

### Message deletion (#241)

Product: [messaging-essentials.md](../product/messaging-essentials.md) (lot 1). OpenAPI 0.14.0.

| Route | Who | Notes |
| --- | --- | --- |
| `DELETE /conversations/:id/messages/:messageId` | Author | **200** `{ item }`; **403** `forbidden` / `not_author`; **404** `message_not_found`; **409** `message_deleted` |

A deleted message stays in `GET …/messages` and as the inbox `lastMessage`, with `deletedAt` set and no `body`, `attachment` or annotation counts: render it as "Message deleted". It no longer counts as unread. Its media object and annotations are gone; annotation routes on it answer **409** `message_deleted`. The conversation WebSocket pushes `{ type: "message.deleted", conversationId, messageId, deletedAt }`.

### Reports and blocks (#241)

Product: [messaging-essentials.md](../product/messaging-essentials.md) (section 1.4). OpenAPI 0.15.0.

| Route | Who | Notes |
| --- | --- | --- |
| `POST /conversations/:id/reports` | Participant | `{ messageId?, reason, details?, block? }`, `reason` in `spam`, `harassment`, `inappropriate`, `other`. No `messageId`: the other person is reported. **400** `cannot_report_own_message`; **409** `message_deleted`, `already_reported` |
| `POST /users/:id/block`, `DELETE /users/:id/block` | Any user | `{ blocked }`. Idempotent. Only the blocker lifts a block |
| `GET /me/blocks` | Signed in | `{ items: [{ id, displayName, avatarUrl?, blockedAt }] }`, the members the viewer blocked, newest first |
| `GET /admin/chat-reports?status=open\|resolved\|dismissed\|all` | Admin | Reporter, reported user, reason, details, the message as reported (`deletedSince` when its author deleted it; media link while open) |
| `PATCH /admin/chat-reports/:id` | Admin | `{ status, deleteMessage? }`; `deleteMessage` only with `resolved`, deletes the message for both and pushes `message.deleted` |

While a block holds in either direction, sending a message, an annotation or a reply answers **403** `blocked`, and `POST /conversations` refuses to start a new conversation (an existing one is still returned). `GET /conversations` items and `GET …/messages` carry `blockedByMe` and `canSend`: show "You cannot reply to this conversation" when `canSend` is false, and the unblock action when `blockedByMe` is true.

### Message requests

Product: [connections.md](../product/connections.md) (slice 1). OpenAPI 0.49.0.

A first message to someone who has not dealt with the sender waits as a **request**. The rule ("the recipient acted first") is in `apps/api/src/services/message-requests.ts`.

| Route | Who | Notes |
| --- | --- | --- |
| `PATCH /conversations/:id/request` | Recipient | `{ status: "accepted" \| "ignored" }`. Returns `{ requestState }`. **403** `blocked` (accepting while a block holds); **409** `request_not_pending`. An ignored request can still be accepted |
| `GET /conversations` | Participant | Accepted conversations and waiting requests; `?requests=ignored` for the ones set aside. A conversation without a message left is not a request |
| `POST /conversations/:id/messages` | Sender | As a request: one text message until there is an answer (**403** `request_pending`), **400** `request_text_only`, `request_too_long` (500 characters), **429** `rate_limited` (10 requests in 24 hours). A recipient who writes accepts |

`GET /conversations` items and `GET …/messages` carry:

- `requestState`, the viewer's own answer: `accepted`, `pending` or `ignored`. The sender always reads `accepted`.
- `context`, for the recipient: what the two share (`project`, `mission` or `help`).
- `sendBlocker`, when `canSend` is false: `blocked`, `request_pending`, or `contact_not_allowed` ([contact setting](#contact-setting)).
- `nextMessageIsRequest`: hide the attachments and limit the text.

Until both have accepted, `peerLastReadAt`, `conversation.read` and `conversation.typing` are not sent, edits and reactions answer **403** `request_pending`, and nothing is pushed. The sender reads the same thing whether the request is unopened, read or ignored. The conversation socket pushes `{ type: "conversation.request_accepted", conversationId }` once it is accepted. `GET /me/badges` has `messageRequests`, and `unreadMessages` leaves requests out.

### Contact setting

Product: [connections.md](../product/connections.md) (slice 2). OpenAPI 0.50.0.

`PATCH /users/me` takes `contactPolicy`: `everyone` (at first), `shared_context` or `nobody`. `GET /auth/me` returns it; the public profile does not. It decides who can send a **first message**: the people the member has dealt with always can, and a request already received stays.

| Route | Who | Notes |
| --- | --- | --- |
| `GET /users/:id/contact` | Signed in | `{ blockedByMe, contactBlocker?, reportConversationId? }`, for the actions of a profile. `contactBlocker`: `blocked` or `contact_not_allowed`. `reportConversationId`: a conversation where this member wrote, to use with `POST /conversations/:id/reports`. **400** `cannot_message_self` |
| `POST /conversations` | Signed in | **403** `contact_not_allowed` when there is no conversation yet |
| `GET` / `POST /conversations/:id/messages` | Participant | An empty conversation reads `canSend: false`, `sendBlocker: contact_not_allowed`, and sending answers **403** with the same code. The list (`GET /conversations`) does not carry this blocker |

The blocked person also reads `contactBlocker: blocked`. Tell them that they cannot write, not that they were blocked.

### Connections

Product: [connections.md](../product/connections.md) (slices 3 and 4). OpenAPI 0.53.0. In the app, a member's connections are their « équipage » (crew).

One row per pair in `member_connections`. The rules are in `apps/api/src/lib/connections.ts`, what an acceptance opens in `apps/api/src/services/connections.ts`.

| Route | Who | Notes |
| --- | --- | --- |
| `GET /me/connections?state=accepted\|incoming\|outgoing&page=` | Signed in | 24 per page, `pagination.hasMore`. `incoming`: something in common first, with `context` and `note`. `outgoing`: `waiting` or `expired` |
| `POST /me/connections/seen` | Signed in | **204**. Takes the acceptances off `connectionAnswers` |
| `GET /users/:id/connection` | Signed in | `{ state, canRequest, requestBlocker?, noteRequired, context?, at?, note?, ignored? }`, for the profile |
| `POST /users/:id/connection` | Signed in | `{ note? }`, 200 characters at most. **201** sent, **200** connected (crossed requests). **400** `self_connection`, `note_required` (20 characters, when `noteRequired`); **403** `blocked`, `contact_not_allowed`; **409** `already_connected`, `already_requested`, `request_too_soon`; **422** `content_rejected`; **429** `rate_limited` (20 in 24 hours) |
| `PATCH /users/:id/connection` | Recipient | `{ status: "accepted" \| "ignored" }`. **409** `request_not_pending` |
| `DELETE /users/:id/connection` | Requester, or either once connected | **204**. **404** `connection_not_found` |
| `GET /users/:id/connections?page=` | In that crew | The crew of a member who shows it, 24 per page with `pagination.hasMore`. **403** `forbidden` otherwise. Hide the list when it is empty |
| `POST /users/:id/connection/reports` | Recipient | `{ reason, details?, block? }`. **409** `request_not_pending`, `already_reported`. Handled in `GET /admin/chat-reports` with `source: connection_request` and `connectionRequest` in place of `message` |

`PATCH /users/me` takes `connectionsVisibility`: `only_me` (at first) or `connections`, read back on `GET /auth/me` only. A link shows to someone else only if both ends chose `connections`. Never say that people are missing from the list, and never show a number of connections.

A request that was ignored, reported or never opened reads the same for its author. Never show them more than "waiting", then "no answer" after 30 days.

Connected members write to each other's inbox directly. Accepting also accepts a message request between the two, and the note becomes the first message. A block removes the connection or cancels the request. `GET /me/badges` has `connectionRequests` and `connectionAnswers`, and `inbox.changed` goes out without a `conversationId` when only a connection changed.

### Member search

Product: [member-search.md](../product/member-search.md). OpenAPI 0.61.0. The rules are in `apps/api/src/services/member-search.ts`.

| Route | Who | Notes |
| --- | --- | --- |
| `GET /users?q=&skill=&page=` | Signed in | `{ items: [{ member, connection, context? }], pagination }`. A name, a skill (its slug), or both. By name, 24 at most and no second page: `hasMore` asks for a more precise name. With a skill, pages of 24. Already in order: crew, then something in common, then the others. **400** `search_too_short` (two letters), `invalid_query` (a page without a skill); **404** `skill_not_found`; **429** `rate_limited` (30 a minute, 200 in 24 hours, each page counts) |

`PATCH /users/me` takes `searchable` (boolean), read back on `GET /auth/me` only. **Null means that the member was never asked**: they are not found, and the app asks them with a banner. `POST /auth/register`, `POST /auth/passkey/register/options` and `POST /legal/accept` take `searchable: true` from a form that says that members can find each other by name, or by a skill others vouched for; a form that does not say it leaves the field out.

A hidden, blocked or unknown name gives the same empty answer: show the same text for all three. The search reads the name only, never the e-mail address behind a member without a name.

### Live chat channels (#241)

| Socket | Token | Events |
| --- | --- | --- |
| `GET /conversations/:id/ws?token=` | `GET /conversations/:id/ws-token` | Everything in an open thread. Also marks the user as present, which skips web push |
| `GET /me/ws?token=` | `GET /me/ws-token` | `{ type: "inbox.changed", conversationId? }` when a message is sent, edited or deleted (both participants) or read (the reader), or when a [connection](#connections) changes: refetch `GET /conversations` (inbox) and `GET /me/badges` (navbar). One socket per tab, open on every signed-in page with the sidebar. Does not count as present |

Both tokens last 60 seconds and are only checked on connection. The BFF token routes add `apiBaseUrl` (`PUBLIC_API_URL`). The API pings every 30 seconds so proxies keep idle sockets; each time a socket opens, the first one included, the browser refetches once, because nothing reports what changed between the server render (or the lost connection) and the opening. A list that joins an inbox socket already open does the same. In an open conversation this adds the missed messages and updates the ones on screen: text, deletion, quotes, reactions and "Seen" (latest page only, not the block state), and whether a message request was accepted. The hub is in memory: one API instance per environment.

### Web push (#241 lot 3)

Product: [messaging-essentials.md](../product/messaging-essentials.md) (section 3.3). OpenAPI 0.23.0. Variables: [environment-variables.md](../deployment/environment-variables.md#chat-web-push-api).

| Route | Notes |
| --- | --- |
| `GET /push/config` | Public. `{ enabled, publicKey? }`; `enabled` false without VAPID keys |
| `POST /me/push-subscriptions` | `PushSubscription.toJSON()` (`{ endpoint, expirationTime, keys: { p256dh, auth } }`; `expirationTime` is accepted and ignored). One row per endpoint, moved to the latest account that subscribes from that browser. **400** `push_endpoint_not_allowed` unless the endpoint is `https` on a known push service (FCM, Mozilla, Windows, Apple), so the API never posts to arbitrary URLs; **503** `push_disabled` |
| `DELETE /me/push-subscriptions` | `{ endpoint }`, the viewer's own only. **204** |

When a message, an annotation or a reply is created, the API pushes to the other participant's browsers unless: push is off, they turned `notifyOnMessage` off (`PATCH /users/me`, on at first), a block holds, the message waits as a request, they have that conversation open (a live socket on this API instance), or they got a push for that conversation less than 2 minutes ago. The payload is `{ type: "chat", conversationId, senderName, activity, messageKind, url }`, **never the text**. Subscriptions answered 404 or 410 by the push service are deleted.

Missions use the same subscriptions ([missions.md](../product/missions.md#slice-6--push-notifications-built)). The API pushes when someone applies (to the author), an application is accepted or not selected (to the applicant, same payload for both), a deliverable link is added or changed (to the author), work is validated (to the applicant), a mission is cancelled or completed (to the pending applicants and the participants without a validation) and a participant leaves a running mission (to the author), unless: push is off, the recipient turned `notifyOnMission` off (`PATCH /users/me`, on at first), the mission is hidden, a block holds, or they got a push for the same mission and event less than 15 minutes ago. The payload is `MissionPushPayload`: `{ type: "mission", missionId, missionTitle, event, actorName?, skills?, url }`, never a message, a comment or the answer.

Help requests use them too ([help-requests.md](../product/help-requests.md)). The API pushes to the author of a request when a reply becomes visible: posted, approved by an admin, or edited out of moderation. Not when: push is off, it is their own reply, the request is deleted or under moderation, they turned `notifyOnComment` off (`PATCH /users/me`, on at first), a block holds, or the same person got them a push for that request less than 15 minutes ago. When the author says that a reply helped, whoever wrote it gets `helpful`, under the same rules. The payload is `HelpRequestPushPayload`: `{ type: "help_request", helpRequestId, requestTitle, event: "reply" | "helpful", actorName?, url }`, never the text of the reply.

When a mission is published, the API pushes `published` to the members with an alert on one of its skills, with `skills`, the labels that match, and the address of the mission. Three of these at most per member in 24 hours.

Inviting someone pushes `invited` to them, with the name of the author and the address of the mission. When they accept, the author gets `joined`. Saying no sends nothing.

**Adding an event.** Browsers keep their version of the worker for a while, so a new event goes in `MissionPushEvent` and `public/sw.js` first, and the API sends it only once that is deployed. An event the worker does not know reads "There is news about this mission" and opens the address in the payload.

Web: `public/sw.js` shows the notification (French or English from the browser language, one per conversation, click opens or focuses the thread), `app/manifest.ts` lets iPhone users add the site to the home screen (push works there only), and a bell in the inbox header turns notifications on or off for this browser.

### Search (#241 lot 3)

Product: [messaging-essentials.md](../product/messaging-essentials.md) (section 3.2). OpenAPI 0.22.0.

| Route | Notes |
| --- | --- |
| `GET /conversations/search?q=&page=` | Viewer's conversations only. Message text and captions, annotations, annotation replies. French full text, case and accents ignored ("echoue" finds "échoué", "erreur" finds "erreurs"). Newest first, 20 per page, `pagination.hasMore`. **400** `invalid_query` under 2 or over 200 characters. Deleted content is left out |
| `GET /conversations/:id/messages?around=<messageId>` | 10 older messages, that one, and up to 990 newer; `hasNewer` when the window stops before the newest. **404** `message_not_found` |
| `GET /conversations/:id/messages?before=<messageId>&limit=` | "Load older": the page just before that message, chronological, with `hasOlder`. **404** `message_not_found` |

Each hit: `conversationId`, `otherParticipant`, `messageId` (the annotated video for annotation hits), `source`, `annotationId?`, author, `messageKind`, `createdAt`, plain-text `excerpt` and `highlights` (`[start, end)` ranges). Render the excerpt as text and wrap the ranges, never as HTML. The web opens a hit at `/messages/<conversationId>?message=<messageId>`.

Every messages page carries `hasOlder` (and `hasNewer` for an `around` window): the web shows "Load earlier messages" at the top of the thread, and, in a search window, a bar to go to the latest messages (live messages are not appended after the gap).

Index: generated `search_vector` columns (migration `0032_chat_search`), `to_tsvector('french', …)` over lowercased text with accents folded by `translate()` and the ligatures œ / æ expanded to oe / ae (no extension needed), GIN indexes. The character lists live in the migration and in `apps/api/src/services/chat-search.ts`.

### Images and PDF (#241 lot 3)

Product: [messaging-essentials.md](../product/messaging-essentials.md) (section 3.1). OpenAPI 0.21.0.

Same route as recordings, `POST /conversations/:id/messages` multipart: `kind` `image` (PNG, JPEG, WebP, GIF) or `file` (PDF), `source=upload`, no `durationMs`, optional `body` (caption) and `replyToMessageId`. 10 MB at most. The API checks the first bytes against the declared type (**400** `invalid_file_type`, also for SVG); a recording kind with `source=upload` or an image with a recording source answers **400** `invalid_media_source`. The multipart file name (last path segment, control characters and quotes removed, 200 characters) comes back as `attachment.name`.

PDF objects are stored with `Content-Disposition: attachment` (R2) or served with it (local disk), so they download instead of rendering on the media host. The web strips image metadata in the browser before upload (canvas re-encode of JPEG, PNG and WebP, longest side 2560 px; GIF unchanged).

### Edit, reply, reactions, seen, typing (#241 lot 2)

Product: [messaging-essentials.md](../product/messaging-essentials.md) (section 2). OpenAPI 0.18.0.

| Route | Who | Notes |
| --- | --- | --- |
| `PATCH /conversations/:id/messages/:messageId` | Author | `{ body }`, text messages only; sets `editedAt`. **400** `not_a_text_message`; **403** `not_author`, `blocked`; **409** `message_deleted` |
| `POST /conversations/:id/messages` | Participant | Optional `replyToMessageId` (JSON or multipart field). **400** `invalid_reply_to` (other conversation); **409** `message_deleted` |
| `PUT` / `DELETE /conversations/:id/messages/:messageId/reactions/:emoji` | Participant | One of `👍 ❤️ 😂 😮 🙏 ✅` (URL-encoded; `❤️` includes U+FE0F). Idempotent. Returns `{ reactions }`. **400** `invalid_emoji`; **403** `blocked`; **409** `message_deleted` |

`ChatMessage` gains `editedAt`, `replyTo` (`{ id, userId, userName, kind, excerpt?, deleted }`, excerpt up to 140 characters) and, in REST responses, `reactions` (`[{ emoji, count, mine }]` in picker order). `GET …/messages` adds `peerLastReadAt`: show "Seen" under the viewer's last message created at or before it.

WebSocket events: `message.updated` `{ conversationId, item }` (no `reactions`), `message.reactions` `{ conversationId, messageId, userId, emoji, added, counts }` (keep your own `mine`, flip it only when `userId` is you), `conversation.read` `{ conversationId, userId, lastReadAt }` (sent on `PATCH …/read` and when a participant sends), `conversation.typing` `{ conversationId, userId }`. The client sends `{"type":"typing"}` on the socket while composing; the API relays it to the other participant at most every 3 s and drops it while a block holds. Show "typing…" for about 5 s after the last one.

---

## BFF Next (`apps/web` — same-origin)

The browser calls **Web**; Route Handlers proxy to `API_URL` (server-side).

| BFF route | Upstream API | Notes |
|-----------|--------------|--------|
| `GET /api/feed` | `GET /feed` | **502** when upstream or JSON is invalid |
| `GET /api/help-requests/:id` | `GET /help-requests/:id` | **404** propagates; **502** when upstream is invalid |
| `GET /api/help-requests/similar` | `GET /help-requests/similar` | The title is passed on. The form shows nothing on an error |
| `GET /api/mentor/feed` | `GET /mentor/feed` | **502** when upstream or JSON is invalid |
| `GET /api/auth/me` | `GET /auth/me` | **401** `{ "error": "missing_token" }` when cookie is missing |
| `POST /api/auth/login` | `POST /auth/login` | Forwards upstream `Set-Cookie` |
| `GET /api/me/google`, `GET /api/me/google/connect` | `GET /me/google`, `GET /me/google/connect` | Connect Google from the profile. Back on `/profile?google=linked`, `denied`, `already_linked` or `failed` ([ADR 0007](../adr/0007-oauth-google-sso.md#linking-to-an-existing-account)) |
| none, read by the sign-up page on the server | `GET /auth/google/config` | Public, `{ "configured": boolean }`. The Google button shows only on `true`; no answer hides it |
| `GET /api/auth/google` | `GET /auth/google` | Leaves for Google. Relays the cookie `google_oauth`, which binds the sign-in to this browser ([ADR 0007](../adr/0007-oauth-google-sso.md), decision 3) |
| `GET /api/auth/google/callback` | `GET /auth/google/callback` | Forwards the cookie `google_oauth`, which a sign-in needs, and the session, which connecting from the profile needs |
| `POST /api/help-requests` | `POST /help-requests` | **401** `{ "error": "missing_token" }` when cookie is missing; forward Bearer |
| `POST /api/help-requests/:id/responses` | `POST /help-requests/:id/responses` | **401** `{ "error": "missing_token" }` when cookie is missing; forward Bearer |
| `POST /api/users/me/avatar` | `POST /users/me/avatar` | Multipart field `file` (JPG, PNG or WebP), sent on as base64 JSON; **400** `missing_file` or `invalid_file_type` |
| `DELETE /api/users/me/avatar` | `DELETE /users/me/avatar` | Removes the photo |

**Outside BFF (Phase 1–2 API, direct consumption or to relay):** `GET /subjects`, `PATCH /help-requests/:id`, `POST …/help-mentor`, `POST …/likes|bookmarks`, `GET /me/*`, `PATCH|DELETE …/responses/:responseId`. Add Route Handlers under `apps/web/app/api/*` when building matching web screens.

---

## Rails parity (thp-final) — API (phases 1–7) {#rails-parity-thp-final--api}

Progressive alignment with reference app `apps/thp-final` (HTML/Turbo, **not** Events). **Hub:** [tasks/api-rails-parity/README.md](../tasks/api-rails-parity/README.md). API/agent/types scope — BFF web to add per screen.

### Main phases

| Phase | OpenAPI | Focus | Task doc |
|-------|---------|--------|----------|
| 1 | ≥ 0.3.0 | Enriched feed, subjects, request CRUD, help-mentor | [phase1](../tasks/api-rails-parity-phase1/README.md) |
| 2 | ≥ 0.4.0 | Likes, bookmarks, `/me/*`, responses CRUD | [phase2](../tasks/api-rails-parity-phase2/README.md) |
| 3 | ≥ 0.5.0 | Auth register, profiles, legal | [phase3](../tasks/api-rails-parity-phase3/README.md) |
| 4 | ≥ 0.6.0 | Resources, subject requests, mentor dashboard | [phase4](../tasks/api-rails-parity-phase4/README.md) |
| 5 | ≥ 0.7.0 | REST messaging | [phase5](../tasks/api-rails-parity-phase5/README.md) |
| 6 | ≥ 0.8.0 | Admin, moderation, denylist | [phase6](../tasks/api-rails-parity-phase6/README.md) |

### Supplementary lots (gaps)

| Lot | OpenAPI | Focus | Task doc |
|-----|---------|--------|----------|
| A | 0.8.1 | Soft delete post + reject mentor resource | [api-parity-delete-reject](../tasks/api-parity-delete-reject/README.md) |
| 5b | 0.9.0 | Real-time WebSocket chat | [phase5b](../tasks/api-rails-parity-phase5b/README.md) |
| 7 | 0.10.0 | Suggest-tags + `ai_summary` (agent + outbox) | [phase7](../tasks/api-rails-parity-phase7/README.md) |

**Parity migrations:** `apps/api/drizzle/0005` … `0011_api_soft_delete_help_requests.sql`.  
**Routes:** `apps/api/src/routes/{feed,subjects,help-requests,social,me,auth,users,legal,resources,subject-requests,mentor,conversations,conversations-ws,suggest-tags,admin}.ts`; agent `apps/agent/src/{tag-suggest,summary-generate}.ts`.  
**Env lots 5b/7:** `AGENT_URL`, `AI_SUMMARY_ENABLED` (API); `ANTHROPIC_API_KEY` (agent), for the AI help of the project form and the second opinion of the moderation. The second opinion also needs `AGENT_MODERATION_ENABLED=true` (API).  
**Product MOC:** [product/user-journeys.md](../product/user-journeys.md).

---

## Post-deploy smoke

Script: [scripts/smoke-dev.sh](../scripts/smoke-dev.sh) — root command `pnpm smoke:dev`.

Optional variables:

| Variable | Default | Role |
|----------|---------|------|
| `BASE_WEB` | `https://dev.allaboard.fr` | Next origin |
| `BASE_API` | `https://api-dev.allaboard.fr` | Fastify origin |
| `MVP_LOGIN_PASSWORD` | (empty) | When set: smoke `POST /auth/login` + `POST /help-requests` on API |

Examples:

```bash
# Dev HTTPS (Dokploy)
pnpm smoke:dev

# Local (API + Web running)
BASE_WEB=http://127.0.0.1:3000 BASE_API=http://127.0.0.1:4000 SMOKE_LOGIN_PASSWORD=dev-only-password pnpm smoke:dev
```

Manual Dokploy runbook: [deployment/runbooks/dev-phase2.md](../deployment/runbooks/dev-phase2.md).

---

## E2E Playwright (#35)

Config: [apps/web/playwright.config.ts](../apps/web/playwright.config.ts) — starts **API** (port 4000) then **Web** (port 3000) unless `PLAYWRIGHT_SKIP_WEBSERVER` is set.

Scenarios: [apps/web/e2e/](../apps/web/e2e/) — feed, help-request, admin, landing (public `/`), subjects (`/subjects/[slug]`), i18n, chat, mentor.

**Web parity P3 staging checklist:** [tasks/web-parity-p3/README.md](../tasks/web-parity-p3/README.md#e2e--staging-https-manual).

| Command | Context |
|---------|---------|
| `pnpm test:e2e` | Local: Postgres required (`DATABASE_URL`, see [scripts/e2e-playwright.sh](../scripts/e2e-playwright.sh)) |
| `E2E_WEB=production pnpm test:e2e` | Same, on a production build, as the CI does |
| `pnpm --filter web run test:e2e` | Same, without migration wrapper |
| `PLAYWRIGHT_SKIP_WEBSERVER=1 pnpm --filter web run test:e2e` | Stack already running (`pnpm dev:local`) |

**CI:** job `e2e` in [.github/workflows/ci.yml](../.github/workflows/ci.yml) (paths-filter `apps/web`, Postgres service, `MVP_LOGIN_PASSWORD=ci-test-login-password`).

**Dev server or production build:** locally, the web app runs on `next dev`, which compiles each page on its first visit. The CI sets `E2E_WEB=production`: it builds the web app once, then [scripts/e2e-serve.sh](../../scripts/e2e-serve.sh) serves the standalone output, as the Docker image does. The API runs from source in both cases. Use `E2E_WEB=production` to reproduce a CI failure.

---

### Code paths

| Item | Location |
|------|----------|
| `FeedResponse` | `packages/types/src/index.ts` |
| `HelpRequestDetailResponse`, `AuthMeResponse`, `MentorFeedResponse` | `packages/types/src/index.ts` |
| `getApiBaseUrl`, `parseFeedResponse`, `fetchFeed`, `fetchHelpRequest`, `fetchMentorFeed`, `fetchAuthMe` | `apps/web/lib/api-server.ts` |
| Async feed page + `fetchFeed` | `apps/web/app/(app)/page.tsx` |
| SSR feed UI / error / empty | `apps/web/components/features/home-content.tsx` |
| Request detail page | `apps/web/app/(app)/requests/[id]/page.tsx`, `help-request-detail-content.tsx` |
| Mentor dashboard | `apps/web/app/(app)/mentor/page.tsx` |
| BFF `GET /api/feed` | `apps/web/app/api/feed/route.ts` |
| BFF `GET /api/help-requests/[id]`, `GET /api/mentor/feed`, `GET /api/auth/me` | `apps/web/app/api/help-requests/[id]/route.ts`, `mentor/feed/route.ts`, `auth/me/route.ts` |
| BFF `POST /api/auth/login`, `POST /api/help-requests` | `apps/web/app/api/auth/login/route.ts`, `apps/web/app/api/help-requests/route.ts` |
| SQL schema + Drizzle migrations | `apps/api/src/db/schema.ts`, `apps/api/drizzle/` (incl. `0005` / `0006` Rails parity) |
| Modular API routes (parity) | `apps/api/src/routes/feed.ts`, `subjects.ts`, `help-requests.ts`, `social.ts`, `me.ts` |
| API startup (migrations) | `apps/api/src/index.ts`, `apps/api/src/migrate.ts` |
| Help request form | `apps/web/app/(app)/help/new/page.tsx`, `help-request-form.tsx` |
| `QueryClientProvider` | `apps/web/app/providers.tsx`, `apps/web/app/layout.tsx` |
| `useQuery` feed + detail | `feed-client-preview.tsx` (`['feed']`), `help-request-detail-client.tsx` (`['help-request', id]`) |
| `useMutation` create | `help-request-form.tsx` — `invalidateQueries({ queryKey: ['feed'] })`, redirect `/requests/[id]` |
| Tests | `apps/web/tests/api-server.test.ts`, `bff-phase2.test.ts`, `home-content.test.tsx`; `apps/api/src/app.test.ts` |
| Smoke | `scripts/smoke-dev.sh` (`pnpm smoke:dev`) — includes `GET /help-requests/:id` when auth smoke runs |
| E2E Playwright | `apps/web/e2e/`, `playwright.config.ts`, `scripts/e2e-playwright.sh` (`pnpm test:e2e`) |

**Cache:** the public server reads stay in the Next.js data cache: 60 seconds for the feed, help requests and resources, 5 minutes for subjects. Each carries a tag from `apps/web/lib/cache-tags.ts`. BFF reads (`/api/feed`…) use `cache: 'no-store'`.

A BFF route that changes cached data passes its tags to `relayAuthenticatedFetch` (or calls `revalidateAfterChange`), so members see their change on the next page. The feed carries two tags, `help-requests` and `projects`. A new route that changes a help request, a project, its open spots or its team, a resource or a subject count must do the same, and be added to `apps/web/tests/bff-cache-tags.test.ts`. The cache lives in each web process: with several instances, the others keep the old version until it expires.

---

## Phase 3 client — conventions (repo state)

| Convention | Current choice |
|------------|----------------|
| `queryKey` feed | `['feed']` |
| `queryKey` request detail | `['help-request', id]` |
| Client fetch (home) | **BFF** `GET /api/feed` |
| Client fetch (detail) | **BFF** `GET /api/help-requests/:id` |
| Request creation | `useMutation` + `invalidateQueries({ queryKey: ['feed'] })` |
| Feed invalidation | `invalidateQueries({ queryKey: ['feed'] })` |
| Cross-origin auth | ADR required if `credentials: 'include'` to another origin |

---

## Dokploy checklist (feed / Web–API)

- [x] **Web**: `API_URL` to **internal** API service same environment, port 4000 — **validated** dev smoke (SSR + BFF).
- [x] **API `CORS_ALLOWED_ORIGINS`**: **N/A** for home flow + MVP form (client → BFF). API registers CORS **only** when the variable is set (future cross-origin client fetch) — see [deployment/environment-variables.md](../deployment/environment-variables.md).
- [ ] **After service recreate / rename:** revalidate `API_URL` on Web service (Dokploy internal service names).

---

## History (decision closed)

The former "Phase 1 SSR without TanStack" variant is no longer followed. Single path: **Option B** (SSR feed + Query foundation + client extension on home).

---

## Links

- [Canonical documentation README](../README.md)
- [Documentation index](../INDEX.md)
- [Deployment matrix and variables](../deployment/environment-variables.md)

---

## `.env.example` alignment

The file [.env.example](../.env.example) documents SSR vs client; keep it in sync with the *Environment variables* section above.
