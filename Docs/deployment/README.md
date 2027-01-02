# Deployment

Dokploy / Coolify deployment reference for All-Aboard services.

| Document | Description |
|----------|-------------|
| [environment-variables.md](environment-variables.md) | **Canonical** env var matrix (Web, API, Agent, Indexer) |
| [message-media-storage.md](message-media-storage.md) | Chat audio/video: local disk in dev, S3/MinIO in prod ([ADR 0008](../adr/0008-message-media-object-storage.md)) |
| [dokploy-instance.md](dokploy-instance.md) | Instance facts on Dokploy org **Pretorya** (2026-10-07): domains, branches, internal `API_URL` |
| [staging-promotion-checklist.md](staging-promotion-checklist.md) | Dev → staging promotion checklist ([#31](https://github.com/AllAboard-THP/All-Aboard/issues/31)) |
| [production-checklist.md](production-checklist.md) | **First promotion to production**: decisions, variables, backups, the day itself, going back |
| [runbooks/dev-phase2.md](runbooks/dev-phase2.md) | Manual Dokploy **dev** checklist (Postgres, secrets, smoke) |
| [runbooks/staging-phase2.md](runbooks/staging-phase2.md) | Manual Dokploy **staging** checklist (HTTPS smoke, ADR 0003) |
| [runbooks/free-account-email.md](runbooks/free-account-email.md) | Give an address back to its owner when another account holds it (ADR 0007) |
| [runbooks/delete-member.md](runbooks/delete-member.md) | Erase a member, their content and their files, on request or after 2 years without a sign-in |
| [runbooks/member-accounts-bundler.md](runbooks/member-accounts-bundler.md) | Member accounts (ADR 0011): paymaster deploy, Alto on Dokploy, `/health` and the stuck-bundler restart |
| [migration-pretorya/README.md](migration-pretorya/README.md) | Mestryx → Pretorya migration — start with [DECISIONS.md](migration-pretorya/DECISIONS.md) (empty Postgres on Pretorya) |
| [../guides/web-api-integration.md](../guides/web-api-integration.md) | Smoke commands and API contract journal |
