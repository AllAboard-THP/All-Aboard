# Documentation index

One **canonical source** per topic. Task backlog and priorities: [GitHub Project #3](https://github.com/orgs/AllAboard-THP/projects/3).

**Last updated:** 2026-10-19

---

## Quick links

| I need to… | Go to |
|------------|-------|
| Understand MVP phases and repo state | [README.md](README.md) |
| Wire Web ↔ API (env, `/feed`, smoke journal) | [guides/web-api-integration.md](guides/web-api-integration.md) |
| Deploy or configure Dokploy | [deployment/](deployment/README.md) |
| Contribute UI / Storybook | [design-system/README.md](design-system/README.md) |
| Palette, type, components to use | [design-system/art-direction.md](design-system/art-direction.md) |
| Read an architecture decision | [adr/README.md](adr/README.md) |
| Find notes for a GitHub issue | [tasks/README.md](tasks/README.md) |

---

## Topic → canonical source

| Topic | Canonical | Also see |
|-------|-----------|----------|
| Backlog, priorities, roadmap | [GitHub Project #3](https://github.com/orgs/AllAboard-THP/projects/3) | [backlog.md](backlog.md) (stub) |
| Kanban workflow / project fields | [.github/PROJECT.md](../.github/PROJECT.md) | — |
| Per-issue working notes | `Docs/tasks/<NN>-slug/` | Linked GitHub issue |
| Accepted ADR | [adr/](adr/README.md) | Draft in `tasks/` until merge |
| MVP phases, principles, code state | [README.md](README.md) | — |
| Web ↔ API contract, smoke journal | [guides/web-api-integration.md](guides/web-api-integration.md) | — |
| Environment variables (all services) | [deployment/environment-variables.md](deployment/environment-variables.md) | [dokploy-instance.md](deployment/dokploy-instance.md) |
| Chat audio/video storage (S3 / MinIO) | [deployment/message-media-storage.md](deployment/message-media-storage.md) | [ADR 0008](adr/0008-message-media-object-storage.md) |
| Dokploy instance facts (domains, internal URLs) | [deployment/dokploy-instance.md](deployment/dokploy-instance.md) | Runbooks |
| Dokploy dev runbook (Phase 2) | [deployment/runbooks/dev-phase2.md](deployment/runbooks/dev-phase2.md) | Integration guide |
| Delete a member (runbook) | [deployment/runbooks/delete-member.md](deployment/runbooks/delete-member.md) | `apps/api/src/services/delete-member.ts` |
| Dokploy staging runbook | [deployment/runbooks/staging-phase2.md](deployment/runbooks/staging-phase2.md) | [staging checklist](deployment/staging-promotion-checklist.md) |
| First promotion to production | [deployment/production-checklist.md](deployment/production-checklist.md) | [staging checklist](deployment/staging-promotion-checklist.md) |
| Dev → staging promotion | [deployment/staging-promotion-checklist.md](deployment/staging-promotion-checklist.md) | [#31](https://github.com/AllAboard-THP/All-Aboard/issues/31) |
| JWT / BFF / MVP login | [adr/0001-authentication-strategy.md](adr/0001-authentication-strategy.md) | README, env matrix |
| Production users (argon2 hash) | [adr/0003-authentication-users-production.md](adr/0003-authentication-users-production.md) | Staging checklist |
| Google OAuth SSO | [adr/0007-oauth-google-sso.md](adr/0007-oauth-google-sso.md) | `GOOGLE_*` in env matrix |
| Design system (`@allaboard/ui`, Storybook) | [design-system/README.md](design-system/README.md) | [ADR 0002](adr/0002-design-system-monorepo.md) |
| AppShell / web navigation | [design-system/app-shell.md](design-system/app-shell.md) | [#25](https://github.com/AllAboard-THP/All-Aboard/issues/25) |
| Branding / visual library | [branding/README.md](branding/README.md) | `.cursor/rules/branding-hero-4k.mdc` |
| i18n web FR/EN | [adr/0005-i18n-web-next-intl.md](adr/0005-i18n-web-next-intl.md) | [tasks/75-i18n-web](tasks/75-i18n-web/) |
| Agent / Rubberduck / Intuition | [adr/0004-agent-indexer-architecture.md](adr/0004-agent-indexer-architecture.md) | [tasks/37](tasks/37-agent-indexer/), [67](tasks/67-intuition-bridge/), [68](tasks/68-agent-handoff/), [69](tasks/69-agent-ci-dokploy/) |
| Intuition web3 sources (packages + Core) | [integrations/intuition-web3.md](integrations/intuition-web3.md) | ADR 0004, [task 67](tasks/67-intuition-bridge/) |
| Intuition protocol docs index | [integrations/intuition-docs-index.md](integrations/intuition-docs-index.md) | ADR 0004 |
| Product user journeys (MOC) | [product/user-journeys.md](product/user-journeys.md) | Rails parity notes |
| Certifications on Intuition (web3 scope) | [product/certifications.md](product/certifications.md) | [intuition-web3.md](integrations/intuition-web3.md), ADR 0004 |
| Missions and experience certifications | [product/missions.md](product/missions.md) | [certifications.md](product/certifications.md), ADR 0009 |
| Community votes on resources (web3) | [product/resource-votes.md](product/resource-votes.md) | [certifications.md](product/certifications.md), ADR 0009 |
| Member projects and their +1 (web3) | [product/projects.md](product/projects.md) | [missions.md](product/missions.md), ADR 0011 |
| Optional wallet link on the profile (proposed) | [adr/0012-optional-wallet-link.md](adr/0012-optional-wallet-link.md) | [ADR 0011](adr/0011-member-smart-accounts.md) |
| Quality check of the AI help for the project form | [product/projects-ai-help-quality.md](product/projects-ai-help-quality.md) | [projects.md](product/projects.md) |
| Ideas to enrich member projects (brainstorm, not decided) | [product/projects-ideas.md](product/projects-ideas.md) | [projects.md](product/projects.md) |
| Screen recordings and video annotations (chat) | [product/video-annotations.md](product/video-annotations.md) | ADR 0008, [message-media-storage.md](deployment/message-media-storage.md) |
| Help requests: finding them, the reply that helped, comments on lines of code (not built) | [product/help-requests.md](product/help-requests.md) | [line-comments.md](product/line-comments.md) |
| Chat essentials: deletion, retention, reports, blocks, edit, reactions, search, push | [product/messaging-essentials.md](product/messaging-essentials.md) | [video-annotations.md](product/video-annotations.md), [message-media-storage.md](deployment/message-media-storage.md) |
| Connections between members: message requests, crew, blocking | [product/connections.md](product/connections.md) | [messaging-essentials.md](product/messaging-essentials.md) |
| Rails → Fastify API parity | [tasks/api-rails-parity/](tasks/api-rails-parity/README.md) | Phases [1](tasks/api-rails-parity-phase1/README.md)–[7](tasks/api-rails-parity-phase7/README.md) |
| Long-term stack / dataflow vision | [vision/README.md](vision/README.md) | [architecture/dataflow.md](architecture/dataflow.md) |
| Monetization ideas (brainstorm, not decided) | [vision/monetization-ideas.md](vision/monetization-ideas.md) | [resource-votes.md](product/resource-votes.md), [missions.md](product/missions.md) |

---

## Maintenance rules

1. New task with docs → create `Docs/tasks/<NN>-slug/` + one line in [tasks/README.md](tasks/README.md).
2. Web/API contract or smoke change → [guides/web-api-integration.md](guides/web-api-integration.md) + code; not in `tasks/` unless issue-specific spike.
3. New env variable → [deployment/environment-variables.md](deployment/environment-variables.md).
4. Completed MVP phase → timeline in [README.md](README.md) only.
5. Do **not** recreate issue backlogs in `Docs/` — the GitHub Project is the source of truth.
6. New ADR → unique incrementing number; update [adr/README.md](adr/README.md) and this index.
