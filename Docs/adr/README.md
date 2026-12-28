# ADR (Architecture Decision Records)

**Accepted** decisions merged on `Dev`. Drafts stay in `Docs/tasks/<NN>-<slug>/` until the PR lands.

Format: `NNNN-short-title.md` (incrementing number, **no duplicates**).

## Index

| ADR | Title | Status |
|-----|-------|--------|
| [0001](0001-authentication-strategy.md) | Authentification MVP (Phase 2) — JWT httpOnly + BFF Bearer | Accepté — 2026-05-14 ([#18](https://github.com/AllAboard-THP/All-Aboard/issues/18)) |
| [0002](0002-design-system-monorepo.md) | Design system monorepo (`packages/ui` + `apps/storybook`) | Accepté — 2026-05-20 (Epic [#24](https://github.com/AllAboard-THP/All-Aboard/issues/24)) |
| [0003](0003-authentication-users-production.md) | Authentification produit (users réels, hash argon2) | Accepté — 2026-05-28 |
| [0004](0004-agent-indexer-architecture.md) | Agent Rubberduck & Intuition (Phase 4) — bridge publish, indexer réseau Intuition | Proposé — 2026-05-27 ([#37](https://github.com/AllAboard-THP/All-Aboard/issues/37)) |
| [0005](0005-i18n-web-next-intl.md) | i18n web FR/EN (next-intl) | Accepté — 2026-05-28 ([#75](https://github.com/AllAboard-THP/All-Aboard/issues/75)) |
| [0006](0006-authentication-passkeys.md) | Authentification passkeys (WebAuthn) — remplace password prod + annule Phase 3b | Accepté — 2026-06-11 |
| [0007](0007-oauth-google-sso.md) | Google sign-in (OAuth 2.0) | Accepté — 2026-06-09 |
| [0008](0008-message-media-object-storage.md) | Message media object storage (S3 / MinIO) | Proposé — 2026-10-16 |
| [0009](0009-certifications-intuition.md) | Skill certifications on Intuition (operator publisher, testnet) | Accepté — 2026-11-13 ([#161](https://github.com/AllAboard-THP/All-Aboard/issues/161)) |
| [0010](0010-experience-certifications-missions.md) | Experience certifications from missions (`contributedTo`, mission URL atom) | Proposé — 2026-11-24 ([#193](https://github.com/AllAboard-THP/All-Aboard/issues/193)) |
| [0011](0011-member-smart-accounts.md) | Member smart accounts (passkey, ERC-4337): members sign their attestations, All-Aboard pays | Accepté — 2026-12-01 ([#205](https://github.com/AllAboard-THP/All-Aboard/issues/205)) |
| [0012](0012-optional-wallet-link.md) | Optional wallet link on the profile (signed proof, no signing or payment with it) | Proposé — 2026-12-25 |
