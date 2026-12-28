# Dokploy deployment — All-Aboard instance (reference)

This document describes the **effective** All-Aboard configuration on Dokploy, as observed via MCP `user-dokploy-mcp` on **2026-10-07**. It complements the [theoretical matrix](environment-variables.md) (conventions and variable tables — do not duplicate secret values here).

**Product timeline:** [canonical documentation README](../README.md). **Migration:** [Pretorya migration](migration-pretorya/README.md). Smoke journal: [guides/web-api-integration.md](../guides/web-api-integration.md). Runbooks: [dev Phase 2](runbooks/dev-phase2.md), [staging Phase 2](runbooks/staging-phase2.md).

**Last updated:** 2026-11-16 (GitHub provider link, auto-deploy). Before: 2026-10-07. Public hostnames moved to org **Pretorya** (Dokploy Cloud, `https://app.dokploy.com`). Cursor MCP `user-dokploy-mcp` uses that API (`DOKPLOY_URL=https://app.dokploy.com/api`). Organization id: `Z0AxAmNeoDFUc6WbU3ueP`. Deploy server: `allaboard-pretorya` (`188.245.0.208`).

**Secrets:** database passwords, API keys, tunnel tokens, and the Dokploy API key stay in Dokploy or `.allaboard-migration/` (gitignored). Never commit them. Postgres passwords, `DATABASE_URL`, and `JWT_SECRET` were rotated on **2026-10-07** (dev, staging, production, Rails DB). `RAILS_MASTER_KEY` was not. Copy `.allaboard-migration/phase6/rotated-secrets.env` into a password manager.

**Mestryx:** the previous org is no longer the public path. Cloudflare tunnel `dockploy Mestryx` was **deleted** on 2026-10-07. Public hostnames stay on `allaboard-pretorya`. Old Dokploy projects on the Mestryx host were not stopped (no API key, no SSH). See [phase6-runbook.md](migration-pretorya/phase6-runbook.md).

---

## Projects

| Project | Environments | What runs |
|---------|--------------|-----------|
| `AllAboard monorepo website` | `dev`, `staging`, `production` | Web + API + Postgres 18 per env. **Storybook** on `dev` only. |
| `website` | `production` | Rails `rails-fullstack` + Postgres 18 |
| `Infra` | `production` | Compose `cloudflared` (tunnel `allaboard-pretorya`) |

Git repos: `AllAboard-THP/All-Aboard` (MVP) and `AllAboard-THP/Projet-Final---All-aboard` (Rails, branch `deploy`).

**Not on this instance:** Indexer, and Agent in production. Do not recreate the Indexer (legacy). The Agent is back on **dev** and prepared on **staging**, for the AI help of the project form (decided 2026-12-27): [setup](#agent-dev-and-staging). See [ADR 0004](../adr/0004-agent-indexer-architecture.md).

Postgres on Pretorya was created **empty** (migrations + seed). Mestryx dumps were not restored ([DECISIONS.md](migration-pretorya/DECISIONS.md)).

---

## Docker build (Node services)

| Parameter | Value |
|-----------|--------|
| `buildType` | `dockerfile` |
| `buildPath` | `/` (monorepo root) |
| `dockerContextPath` | `.` |
| Git submodules | disabled (`enableSubmodules: false`) |
| Trigger | `push`, `autoDeploy: true` on Web, API, and Storybook |
| Git provider | GitHub App `Dokploy-2026-10-06-jvxt9b` (`githubId` `j3Oenpv8JPMTut2Em4ADc`), linked on all 7 MVP apps |

| Application | Dockerfile | Port |
|-------------|------------|------|
| Web | `infra/docker/Dockerfile.web` | 3000 |
| API | `infra/docker/Dockerfile.api` | 4000 |
| Storybook (dev only) | `infra/docker/Dockerfile.storybook` | 8080 |
| Rails | repo root `Dockerfile` | 3000 |

---

### Auto-deploy needs the GitHub provider link

A push deploys an app only if the app is linked to a GitHub provider (`githubId` set). Dokploy matches the GitHub App's push event to apps through that link. With `githubId` null, the app still shows `sourceType: github`, `autoDeploy: true` and `triggerType: push`, and manual deploys still work because the repo is public, but **no push ever deploys it**.

This happened after the Pretorya migration: the 7 MVP apps had `githubId` null, so nothing deployed from 2026-10-07 to 2026-11-14 although 21 PRs were merged into `Dev`. Two Dokploy GitHub Apps are installed on the org (`dokploy-2026-10-05-we3cw1` and `dokploy-2026-10-06-jvxt9b`), and only the 2026-10-06 one exists as a provider in Dokploy.

**Fix (2026-11-14):** `application.saveGithubProvider` on each app with `githubId` `j3Oenpv8JPMTut2Em4ADc` and its existing owner, repository, branch, build path, watch paths and trigger. Confirmed when the merge of [#176](https://github.com/AllAboard-THP/All-Aboard/pull/176) into `Dev` deployed dev API, Web and Storybook within seconds, with no manual step.

**Check:** `application.one` must return a non-null `githubId` for every app. In the UI: the app's General tab, Provider section, shows the GitHub account.

---

## Git branches (observed)

| Environment | Web | API | Storybook |
|-------------|-----|-----|-----------|
| production | `main` | `main` | — |
| staging | `staging` | `staging` | — |
| dev | `Dev` | `Dev` | `Dev` |

Rails: branch `deploy` on `Projet-Final---All-aboard`.

---

## Public domains

TLS terminates at Cloudflare (zone SSL mode **Full**). Dokploy domain objects stay `https: false`. Traffic enters via tunnel `allaboard-pretorya` (`19b7e001-bf8a-46dd-b249-2edae7200c68`) → `cloudflared` on the Pretorya host → Traefik `http://127.0.0.1:80`.

| Environment | Web host | API host | Other |
|-------------|----------|----------|-------|
| production | `allaboard.fr` | `api.allaboard.fr` | Rails `rails.allaboard.fr` |
| staging | `staging.allaboard.fr` | `api-staging.allaboard.fr` | — |
| dev | `dev.allaboard.fr` | `api-dev.allaboard.fr` | `storybook.allaboard.fr` |

Canonical HTTPS origins:

| Environment | Site | API |
|-------------|------|-----|
| production | `https://allaboard.fr` | `https://api.allaboard.fr` |
| staging | `https://staging.allaboard.fr` | `https://api-staging.allaboard.fr` |
| dev | `https://dev.allaboard.fr` | `https://api-dev.allaboard.fr` |

Storybook: `https://storybook.allaboard.fr`. Rails: `https://rails.allaboard.fr`.

A test hostname `pretorya-dev.allaboard.fr` also points at the same tunnel. Smoke: `pnpm smoke:dev` — [dev Phase 2](runbooks/dev-phase2.md).

---

## Internal Docker names (`API_URL`)

Web SSR uses the API container DNS name on the Dokploy network, port **4000**. Observed `API_URL` values (2026-10-07):

| Environment | Web `API_URL` | API app name | Web app name | Postgres app name |
|-------------|---------------|--------------|--------------|-------------------|
| dev | `http://app-synthesize-haptic-interface-qgmgyk:4000` | `app-synthesize-haptic-interface-qgmgyk` | `app-bypass-open-source-panel-87oh51` | `allaboard-monorepo-website-postgres-dev-kllns5-xxsfcn` |
| staging | `http://app-program-neural-pixel-rvg2mp:4000` | `app-program-neural-pixel-rvg2mp` | `app-quantify-online-program-qmm29n` | `allaboard-monorepo-website-postgres-staging-lq3xsf-xo6cvv` |
| production | `http://app-navigate-1080p-pixel-mwghym:4000` | `app-navigate-1080p-pixel-mwghym` | `app-connect-digital-bus-hjzcw5` | `allaboard-monorepo-website-postgres-production-9uoagl-jkhkgu` |

Storybook (dev) uses the same dev API URL. Rails app name: `app-bypass-mobile-transmitter-ewd5ha`. Rails Postgres: `website-allaboard-rails-3bff2f-majvmg` (database `All-aboard-database`). Compose app name: `infra-cloudflared-e7679e-njiyzm`.

After a recreate, Dokploy may assign a new app name. Update the Web `API_URL` in that environment and redeploy Web.

**Web keys (no values):** `API_URL`, `PUBLIC_API_URL` (public API origin for the chat WebSocket, e.g. `https://api-dev.allaboard.fr`), `NODE_ENV`, `APP_ENV`, `LOG_LEVEL`.

The API is also public on `api*.allaboard.fr`. Browser feed traffic goes through the Next BFF — [guides/web-api-integration.md](../guides/web-api-integration.md).

---

## API (Fastify)

Typical keys: `NODE_ENV`, `APP_ENV`, `LOG_LEVEL`, `PORT=4000`, `DATABASE_URL`, `JWT_SECRET` (≥ 32 characters, distinct per env). Full grid: [environment-variables.md](environment-variables.md).

| Variable | Where |
|----------|--------|
| `MVP_LOGIN_PASSWORD` | **dev** API only |
| `DEV_SEED_PASSWORD` | staging API (and dev if used) — not production ([ADR 0003](../adr/0003-authentication-users-production.md)) |
| `WEBAUTHN_RP_ID`, `WEBAUTHN_RP_NAME`, `WEBAUTHN_ORIGINS` | dev and staging API |

Postgres image: **PostgreSQL 18**. MVP database name `allaboard`, user `allaboard`, port **5432** on the internal host above.

---

## Agent (dev and staging)

Decided 2026-12-27 for the [AI help of the project form](../product/projects.md#slice-20--ai-help-for-the-form-specified-2026-12-27). Until the Agent runs with a key, the form shows no button and nothing else changes.

| Environment | App name | Branch | `AGENT_URL` on the API | State on 2026-12-28 |
|-------------|----------|--------|------------------------|---------------------|
| dev | `allaboard-agent-dev-dcfh6h` | `Dev` | `http://allaboard-agent-dev-dcfh6h:4100` | Runs, used from the form |
| staging | `allaboard-agent-staging-4kg7be` | `staging` | `http://allaboard-agent-staging-4kg7be:4100` | Created, never deployed. Waits for its key and for the promotion of `Dev` |

The setup, to repeat for another environment:

1. **Claude Console**: a [workspace](https://platform.claude.com/settings/workspaces) for this environment, with a [monthly spend limit](https://platform.claude.com/spending/spend-limits), and an API key limited to that workspace. Prefer a key linked to a service account: it keeps working when a member leaves.
2. **Dokploy**, project `AllAboard monorepo website`, the right environment: create the application Agent, from `AllAboard-THP/All-Aboard`, the branch of the environment, with the same GitHub provider as the others. Build type `dockerfile`, file `infra/docker/Dockerfile.agent`, build path `/`, context `.`. Turn off "Create Environment File": the key must not be written in the build folder.
3. **No domain.** The Agent has no authentication: only the API may reach it, on the internal network, port 4100.
4. Environment of the Agent: `ANTHROPIC_API_KEY` (**secret**, never in the API, the site or a commit). The image already sets `PORT=4100` and `NODE_ENV=production`. Deploy.
5. Environment of the API: add its `AGENT_URL` (table above), and redeploy the API. Leave `AGENT_MODERATION_ENABLED` out: the moderation does not change.
6. **Check**: signed in, `/projects/new` shows "Suggest a summary and skills" under the description, a minute later at most. The Agent logs one line per request: `agent: project suggestion ok, 2100 ms, 5120 characters`. `http_401` there means a wrong key.

With `AGENT_URL` set, tag suggestions, answer summaries and the Rubberduck hint go through the Agent again, with simple word rules and no AI.

To turn it all off: remove `AGENT_URL` from the API and redeploy it.

The [quality check](../product/projects-ai-help-quality.md) and the text of the privacy page were approved on 2026-12-28. Production waits for the check on staging.

---

## Storybook, Rails, tunnel

| Service | Env | Branch | Host | Port | Status (2026-10-07) |
|---------|-----|--------|------|------|---------------------|
| Storybook | dev | `Dev` | `storybook.allaboard.fr` | 8080 | deployed (`done`) |
| rails-fullstack | production | `deploy` | `rails.allaboard.fr` | 3000 | deployed (`done`) |
| cloudflared | Infra / production | raw compose | — | host Traefik :80 | compose `done` |

Rails env keys: `RAILS_MASTER_KEY`, `DATABASE_URL` (internal Postgres).

---

## Service status (MCP, 2026-10-07; auto-deploy fixed 2026-11-14)

| Environment | Web | API | Postgres | Notes |
|-------------|-----|-----|----------|-------|
| dev | `done`, autoDeploy | `done`, autoDeploy | `done` | Storybook `done`. Phase 2 seed vars present. |
| staging | `done`, autoDeploy | `done`, autoDeploy | `done` | `DEV_SEED_PASSWORD`, no `MVP_LOGIN_PASSWORD` |
| production | `done`, autoDeploy | `done`, autoDeploy | `done` | Git `main` (Phase 1 app until that branch is promoted) |

Agent and Indexer: **absent** (not disabled leftovers). Since 2026-12-28 dev has an Agent, and staging has one that is not deployed yet: [setup](#agent-dev-and-staging).

---

## Cloudflare

| Tunnel | Id | Status on 2026-10-07 | Ingress |
|--------|----|----------------------|---------|
| `allaboard-pretorya` | `19b7e001-bf8a-46dd-b249-2edae7200c68` | healthy | public hostnames above |
| `dockploy Mestryx` | `e1e5ba46-8988-40db-8e48-1662853a4426` | deleted `2026-10-07T13:44:59Z` | was catch-all 404 only |

Public DNS uses the Pretorya tunnel (cutover `2026-10-07T12:54:03Z`). There is no Mestryx Dokploy API key in the current Pretorya MCP config, so old projects cannot be stopped from this token.

---

## Document maintenance

1. MCP `user-dokploy-mcp` must stay on `https://app.dokploy.com/api` (org Pretorya).
2. Refresh domains, branches, and internal app names from `project-all` / `application-one`. Do not paste `env` blobs (they contain secrets).

**Warning:** Dokploy API responses may include full `env`, GitHub metadata, or server metrics tokens. Do not copy those JSON bodies into the repo or tickets.
