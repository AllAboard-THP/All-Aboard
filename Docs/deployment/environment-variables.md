# Deployment matrix — Dokploy / Coolify

**Canonical documentation** (MVP timeline, TanStack, auth): [README.md](../README.md).

## Purpose

Standardize All-Aboard per-service deployment in Dokploy or Coolify with a single convention for:

- target Dockerfile,
- build context,
- runtime port,
- environment variables,
- healthcheck and deployment strategy.

## Global convention

- **1 deployable service = 1 Dockerfile = 1 Dokploy/Coolify resource**
- Prefer CI build then image deploy (recommended for prod).
- Resource naming: `allaboard-<service>-<env>` (e.g. `allaboard-api-staging`).
- Separate environments: `dev`, `staging`, `prod`.

## Reference Dokploy instance (All-Aboard)

**Canonical source of facts** (domains, branches, internal `API_URL`, Agent/Indexer status): **[dokploy-instance.md](dokploy-instance.md)**. Do not duplicate per-environment URL tables here.

**Feed flow reminder:** SSR uses **internal** `API_URL`; home client uses Next **BFF** `GET /api/feed` (no `NEXT_PUBLIC_API_URL` or browser CORS → Fastify for this flow). Detail: [web-api-integration.md](../guides/web-api-integration.md).

**Chat WebSocket (web, runtime):** set `PUBLIC_API_URL` on the **Web** app to the public API origin of that environment (`https://api-dev.allaboard.fr`, `https://api-staging.allaboard.fr`, `https://api.allaboard.fr`; see [dokploy-instance.md](dokploy-instance.md)). The ws-token BFF returns it so the browser opens `wss://<api>/conversations/:id/ws`. `NEXT_PUBLIC_API_URL` cannot do this: Next bakes it at `next build` and the Docker build gets no build args, so deployed bundles hold `http://127.0.0.1:4000`. Unset `PUBLIC_API_URL`: live chat (new messages, typing, seen, reactions) does not connect outside local dev.

Items still to harmonize **on the instance** (not in this matrix): Agent/Indexer branches vs Web/API in prod — see instance sheet.

## Service → deployment matrix

| Service | App folder | Dockerfile | Port | Base Directory (Dokploy/Coolify) | Build Context | Service type |
|---|---|---|---:|---|---|---|
| Web | `apps/web` | `infra/docker/Dockerfile.web` | 3000 | `/` | repo root | Public HTTP |
| API | `apps/api` | `infra/docker/Dockerfile.api` | 4000 | `/` | repo root | Public HTTP (`api*.allaboard.fr`) + internal SSR calls (`API_URL`) |
| Agent | `apps/agent` | `infra/docker/Dockerfile.agent` | 4100 | `/` | repo root | Internal worker/API |
| Indexer | `apps/indexer` | `infra/docker/Dockerfile.indexer` | 4200 (optional) | `/` | repo root | Worker (often not exposed) |
| Storybook (UI catalogue) | `apps/storybook` | `infra/docker/Dockerfile.storybook` | 8080 | `/` | repo root | Internal or public HTTP (DS doc, not prod web) |

## Environment variables per service

### Common variables (all Node services)

| Variable | Example | Web | API | Agent | Indexer | Required |
|---|---|:---:|:---:|:---:|:---:|:---:|
| `NODE_ENV` | `production` | x | x | x | x | Yes |
| `LOG_LEVEL` | `info` | x | x | x | x | Yes |
| `PORT` | `3000` | x | x | x | x | Yes |
| `APP_ENV` | `dev`, `staging` or `production` | x | x | x | x | Yes. On the API, password sign-in and sign-up are open only with `dev`, `development`, `staging` or `test`: any other name, or none, closes them in a production build |
| `SENTRY_DSN` | `https://...` | x | x | x | x | Recommended |

### Data / cache variables

| Variable | Web | API | Agent | Indexer | Required |
|---|:---:|:---:|:---:|:---:|:---:|
| `DATABASE_URL` |  | x | x | x | Yes (except pure web) |
| `REDIS_URL` |  | x | x | x | Recommended |
| `STORAGE_BUCKET` |  | x | x |  | Recommended (generic; **not** used by chat media) |
| `STORAGE_ENDPOINT` |  | x | x |  | Recommended (generic; **not** used by chat media) |
| `STORAGE_ACCESS_KEY` |  | x | x |  | Yes if used |
| `STORAGE_SECRET_KEY` |  | x | x |  | Yes if used |

### Message media and avatars (API)

Chat audio and video, and profile photos. Local disk is the default for local development. Deployed environments (Dokploy dev, staging, production) use **Cloudflare R2** through the S3 API, with `S3_REGION=auto`. Do not keep video only on a container volume. Steps: [message-media-storage.md](message-media-storage.md#cloudflare-r2-deployed-environments). Decision: [ADR 0008](../adr/0008-message-media-object-storage.md).

| Variable | Required | Default | Role |
| --- | --- | --- | --- |
| `AVATAR_PUBLIC_BASE_URL` | **Yes when deployed** | API origin, outside production | Public address of the avatars, e.g. `https://api-dev.allaboard.fr/uploads/avatars`. Without it, avatar uploads answer 503 |
| `AVATAR_STORAGE_DIR` | No | `data/uploads/avatars` | Local directory of the avatars |
| `PROJECT_COVER_STORAGE_DIR` | No | `data/uploads/projects` | Local directory of the project covers |
| `MESSAGE_MEDIA_STORAGE` | No | `local` | `local` or `s3`, for chat media, avatars and project covers |
| `MESSAGE_MEDIA_STORAGE_DIR` | No | `data/uploads/messages` | Local directory |
| `MESSAGE_MEDIA_PUBLIC_BASE_URL` | Behind a proxy, or public S3 | `http://127.0.0.1:$PORT/uploads/messages` | Public URL prefix. In S3 public-read mode the object key (`messages/...`) is appended |
| `S3_ENDPOINT` | MinIO / non-AWS | unset | S3 API endpoint. Omit for AWS |
| `S3_REGION` | No | `us-east-1` | Region (required by the SDK; MinIO ignores it) |
| `S3_BUCKET` | Yes when `s3` | — | Bucket |
| `S3_ACCESS_KEY` | Yes when `s3` | — | Access key |
| `S3_SECRET_KEY` | Yes when `s3` | — | Secret key |
| `S3_FORCE_PATH_STYLE` | No | `true` if `S3_ENDPOINT` is set | Path-style URLs for MinIO |
| `MESSAGE_MEDIA_S3_PREFIX` | No | `messages` | Object key prefix |
| `MESSAGE_MEDIA_S3_PUBLIC_READ` | No | `false` | `true` = public URL; `false` = presigned GET |
| `MESSAGE_MEDIA_SIGNED_URL_TTL_SECONDS` | No | `3600` | Presigned URL lifetime (60–604800) |

### Chat web push (API)

Off unless all three are set; the API logs `push: on` or `push: off` at startup (#241 lot 3, [messaging-essentials.md](../product/messaging-essentials.md)). One key pair **per environment**, generated once and kept in Vaultwarden (never in Git or chat): `npx web-push generate-vapid-keys`. Changing the pair invalidates every browser subscription of that environment.

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `VAPID_PUBLIC_KEY` | For push | — | Base64url public key, sent to browsers by `GET /push/config` |
| `VAPID_PRIVATE_KEY` | For push | — | **Secret.** Signs the push requests |
| `VAPID_SUBJECT` | For push | — | Contact for push services: `mailto:…` or an `https://` URL of the site |

**Diagnosing.** Each chat activity logs one line, for example `push: message conversation=<id> outcome=sent targets=1 delivered=1 gone=0 failed=0`. Outcomes: `sent`, `watching` (the recipient has the conversation open), `throttled` (one push per recipient and conversation every 2 minutes), `no_subscription` (the recipient never turned the bell on, or did it as another account in that browser), `blocked`, `off`, `error`. Missions log the same way, for example `push: mission.application mission=<id> outcome=sent …`, with two more outcomes: `option_off` (turned off on the profile) and `hidden` (a hidden mission); there, `throttled` means 15 minutes. A refused push logs `push: send failed host=… status=…` with the push service's answer. `push: subscribed user=<id> host=…` confirms a browser was saved. In the browser, the bell logs `push toggle failed` to the console; Chrome's `AbortError: Registration failed - push service error` means the browser cannot reach its push service (Brave's default setting, a VPN or a DNS blocker).

### GitHub

Verified repositories and README import ([projects.md](../product/projects.md), slices 2 and 14). API only.

| Variable | Required | Default | Role |
| --- | --- | --- | --- |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | For verified repositories | unset | OAuth app. They also read public data at 5,000 requests per hour, instead of 60 |
| `OAUTH_GITHUB_CALLBACK_URL` | With them | unset | `https://<web host>/api/me/github/callback`, the same as in the app |
| `WEB_APP_URL` | With them | unset | Web origin, shared with Google sign-in |
| `GITHUB_TOKEN` | No | unset | Token without scope for the README import, only useful without the OAuth app |

When one of the first four is missing, the feature is hidden and the API logs `github: repository checks off` at startup.

**Creating the OAuth app** (an owner of the GitHub organisation, once per environment):

1. Organisation settings → Developer settings → OAuth Apps → New OAuth App.
2. Homepage URL: the web origin. Authorization callback URL: `https://<web host>/api/me/github/callback`. Leave wildcard matching off.
3. Generate a client secret, and add the variables to the API service.
4. After the deployment, the startup log says `github: repository checks on`.

The app asks members for no scope. After replacing the secret, delete the old one on GitHub.

### Auth / security variables

These variables concern **Phase 2** (API auth); see [ADR 0001](../adr/0001-authentication-strategy.md) and [canonical README](../README.md).

| Variable | Web | API | Agent | Indexer | Required |
|---|:---:|:---:|:---:|:---:|:---:|
| `JWT_SECRET` |  | x | x |  | Yes (API with JWT auth — min. 32 characters) |
| `GOOGLE_CLIENT_ID` |  | x |  |  | Yes when Google OAuth active ([ADR 0007](../adr/0007-oauth-google-sso.md)) |
| `GOOGLE_CLIENT_SECRET` |  | x |  |  | Yes when OAuth active |
| `OAUTH_GOOGLE_CALLBACK_URL` |  | x |  |  | Yes when OAuth — BFF URI `/api/auth/google/callback` |
| `WEB_APP_URL` |  | x |  |  | Yes when OAuth — web origin (post-login redirect) |
| `MVP_LOGIN_PASSWORD` |  | x |  |  | Yes in dev/MVP (`POST /auth/login`; replace before broad prod) |
| `SESSION_SECRET` | x | x |  |  | Yes if session |
| `CORS_ALLOWED_ORIGINS` |  | x |  |  | Yes if **browser** calls API directly; **N/A** while flow goes through Next BFF (see integration guide) |
| `RATE_LIMIT_ENABLED` |  | x |  |  | Recommended |

### Blockchain / indexing variables

| Variable | Web | API | Agent | Indexer (legacy) | Required |
|---|:---:|:---:|:---:|:---:|:---:|
| `INTUITION_PUBLISHER_PRIVATE_KEY` |  | x |  |  | **Secret.** Operator wallet that signs certification writes on testnet ([ADR 0009](../adr/0009-certifications-intuition.md)). Unset: the certification publisher stays off and +1s wait in the outbox. Never in the web app or logs |
| `INTUITION_PROFILE_ORIGIN` |  | x |  |  | Web origin used in person atoms (`<origin>/u/<uuid>`), e.g. `https://dev.allaboard.fr`. Defaults to `WEB_APP_URL`. Required for publishing |
| `INTUITION_RPC_URL` |  | x |  |  | Certification publisher RPC; defaults to the testnet public RPC |
| `INTUITION_API_KEY` |  | x |  |  | Intuition Core write key (`ik_…`); never a wallet private key |
| `INTUITION_GRAPHQL_URL` |  | x |  |  | Graph read (spike #67) |
| `INTUITION_NETWORK_ID` |  | x |  |  | Chain id; only testnet `13579` is accepted (default) |
| `INTUITION_MULTIVAULT_ADDRESS` |  | x |  |  | MultiVault override. Default `0x2Ece8D4dEdcB9918A398528f3fa4688b1d2CAB91`, the one the hosted testnet indexer tracks. Do not use the address from `@0xintuition/deployments` (retired) |
| `INTUITION_PUBLISHER_ENABLED` |  | x |  |  | Default `true`; `false` to disable poll |
| `INTUITION_PUBLISHER_POLL_MS` |  | x |  |  | Default `5000` |
| `INTUITION_PROJECT_VOTES_ENABLED` |  | x |  |  | Project +1s on Intuition ([ADR 0011 §2c](../adr/0011-member-smart-accounts.md)): the operator creates a project's terms at its first +1, a co-contributor's claim at the first +1 that includes them, and +1s become member deposits, one per person. Default **on**; `false` keeps +1s in Postgres only. Needs member signing (`AA_*`) and the operator publisher to do anything |
| `INTUITION_RESOURCE_VOTES_ENABLED` |  | x |  |  | Resource votes on Intuition ([ADR 0011 §2b](../adr/0011-member-smart-accounts.md)): the operator creates each published resource's terms and votes become member deposits. Default off; `true` to turn on. Off: votes stay in Postgres only |
| `AA_BUNDLER_URL` |  | x |  |  | Member accounts ([ADR 0011](../adr/0011-member-smart-accounts.md)): Alto JSON-RPC, internal URL, e.g. `http://<alto-service>:4337/rpc`. Unset: member accounts stay off |
| `AA_PAYMASTER_ADDRESS` |  | x |  |  | Verifying paymaster deployed with `pnpm --filter api aa:paymaster deploy` |
| `AA_PAYMASTER_SIGNER_PRIVATE_KEY` |  | x |  |  | **Secret.** Verifying signer of the paymaster. Its own key: not the certification operator key, not the Alto executor key |
| `AA_BUNDLER_EXECUTOR_ADDRESS` |  | x |  |  | Alto executor wallet, read for the low-balance flag in `/health` |
| `AA_BUNDLER_STUCK_AFTER_MS` |  | x |  |  | Default `60000`: an operation without receipt after this marks the bundler stuck |
| `AA_BUNDLER_POLL_MS` |  | x |  |  | Default `10000` |
| `AA_ATTESTATION_DEPOSIT` |  | x |  |  | tTRUST each member attestation deposits (skill +1s, #213). Default `0.01`; MultiVault minimum is `0.001`. Member signing (rows to sign, `/me/member-signing`) is on only when member accounts are on and `INTUITION_PROFILE_ORIGIN` (or `WEB_APP_URL`) is set |
| `AA_SESSION_KEY_QUOTA` |  | x |  |  | Operations one device session key may send over its 30 days (rate limit policy, #214). Default `100`. Each operation signs up to 10 rows |
| `AA_ACCOUNT_TOP_UP_TARGET` |  | x |  |  | tTRUST the operator puts back in each linked member account. Default `0.2` (20 attestations of 0.01). Top-ups run only when member accounts are on, every 10 min, at most 20 per run |
| `AA_ACCOUNT_TOP_UP_BELOW` |  | x |  |  | Refill when the account holds less than this. Default `0.05`; capped at the target |
| `AA_DEPLOYER_PRIVATE_KEY` |  |  |  |  | **Secret, ops only.** Pays the paymaster deploy and deposits from a workstation. Never in Dokploy |
| `INDEXER_START_BLOCK` |  |  |  | x | **Legacy** — do not reactivate |
| `INDEXER_CONFIRMATIONS` |  |  |  | x | **Legacy** |

## Dokploy configuration (per service)

1. Create an **Application** resource (or Docker Compose if grouped multi-service needed).
2. Source: Git repository.
3. Build type: **Dockerfile**.
4. `Base Directory`: `/` (if Dockerfile references monorepo root).
5. Dockerfile path: `infra/docker/Dockerfile.<service>`.
6. Set env vars per service.
7. Configure domain + port + healthcheck.
8. Enable CPU/RAM limits and logs.

Prod note:
- Dokploy recommends preferring CI build+publish to avoid build load on the server.

## Coolify configuration (per service)

1. Create Application resource from Git.
2. Build pack: **Dockerfile**.
3. `Base Directory`: `/`.
4. Dockerfile: `infra/docker/Dockerfile.<service>`.
5. Set service runtime port.
6. Add env vars in dedicated tab.
7. Configure domain/publication per service nature.

Notes:
- Keep `SOURCE_COMMIT` disabled if maximizing Docker cache.
- Use pre/post deployment commands only for simple idempotent actions.

## Recommended healthchecks

| Service | Endpoint / Check | Interval | Timeout |
|---|---|---|---|
| Web | `GET /health` | 30s | 3s |
| API | `GET /health` | 15s | 3s |
| Agent | `GET /health` or queue check | 30s | 5s |
| Indexer | current block check (custom) | 60s | 5s |

## Recommended CI/CD strategy

1. CI validates monorepo:
   - `turbo run lint typecheck test build`
2. CI builds images:
   - `web`, `api`, `agent`, `indexer`
3. CI publishes images (registry).
4. Dokploy/Coolify deploys per service from image/tag.
5. Per-service rollback possible via previous tag.

## Image tag mapping

| Service | Image name | Recommended tag |
|---|---|---|
| Web | `ghcr.io/all-aboard/web` | `sha-<commit>` + `staging`/`prod` |
| API | `ghcr.io/all-aboard/api` | `sha-<commit>` + `staging`/`prod` |
| Agent | `ghcr.io/all-aboard/agent` | `sha-<commit>` + `staging`/`prod` |
| Indexer | `ghcr.io/all-aboard/indexer` | `sha-<commit>` + `staging`/`prod` |

## Pre-deployment readiness checklist

- Service Dockerfile builds locally.
- Environment variables complete and segmented per environment.
- Healthcheck endpoint available.
- JSON logs enabled.
- Service not publicly exposed if unnecessary (agent/indexer).
- Rollback strategy validated.
