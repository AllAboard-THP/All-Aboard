# Projects — member work, endorsed on Intuition

**Status:** product decisions, 2026-12-18. **All four slices built** (pages, sidebar entry, profile card, `/p/[id]` alias, README import, +1; API contract in [web-api-integration.md](../guides/web-api-integration.md#projects-slices-14)). The +1 goes on Intuition testnet as a member deposit, **on by default** (decided 2026-12-19).  
**Builds on:** [missions.md](missions.md) (experience from a mission), [certifications.md](certifications.md) (skill +1), [resource-votes.md](resource-votes.md) and [ADR 0011](../adr/0011-member-smart-accounts.md) (members sign their own deposits).  
**On-chain shape:** [ADR 0011 §2c](../adr/0011-member-smart-accounts.md#2c-project-terms-decided-2026-12-19) (2026-12-19).

This page is the product source of truth for projects: work a member shows on their profile, outside of any mission.

---

## Why

Skill +1s say "they know this tool". Missions say "they did this work for a mentor". A lot of real work happens outside All-Aboard missions: side projects, school projects, open source. Projects let a member show that work, and let peers stand behind it with a +1.

With projects, the profile reads as a full CV: validated skills, experience from missions, and projects endorsed by the community.

---

## Decisions (2026-12-18)

| # | Question | Decision |
| --- | --- | --- |
| 1 | Name | **Projects** ("Projets" in French) |
| 2 | Link to missions | **None.** A project is not tied to a mission and needs no mentor |
| 3 | Who can create a project? | **Any signed-in member** |
| 4 | Project page | Reads like a README: a Markdown text, then a **"Continue on GitHub"** link at the bottom when a repository is linked |
| 5 | Where the text comes from | **Both**: the author writes Markdown in the app, and can **import the repository's README** from GitHub to fill the field. The stored text is always the one in the app |
| 6 | Vote | **+1 only**, a **deposit signed by the member's smart account**, as skill +1s and resource votes ([ADR 0011](../adr/0011-member-smart-accounts.md) §2). Withdrawable |
| 7 | Who can +1? | **Any signed-in member except the project's owner** |
| 8 | Access | From the **owner's profile**, and from a **Projects** page in the navigation |
| 9 | Content of the Projects page | **Only the title "Projects"** for now. Its content is decided later |

---

## Journey

1. Alice opens her profile and adds a project: title, a short summary, an optional GitHub repository, and linked skills.
2. She clicks "Import README from GitHub". The field fills with the repository's README. She edits it and saves.
3. The project shows in a "Projects" card on her profile.
4. Bob opens the project. He reads the text, then follows "Continue on GitHub" to the repository.
5. Bob gives the project a +1. His smart account deposits on the project claim, with the same signing prompt (or session key) as a skill +1.
6. The project shows its +1 count. Once on-chain, Bob's +1 links to his deposit on the explorer.
7. Bob can withdraw his +1. On-chain, his position is redeemed.

---

## Rules

- **Owner**: the member who creates the project. Only they edit or delete it.
- **Repository**: optional. `https://github.com/<owner>/<repo>` only, checked by format, same validation as `missions.github_repo_url`.
- **Text**: optional Markdown, up to 20,000 characters. Title (3 to 120) and summary (10 to 280) are required plain text. All three go through the existing moderation (`services/profanity.ts`: denylist, then Claude moderation when enabled), imported or typed.
- **README import**: public repositories only. The API reads the README through the GitHub REST API (`GET /repos/{owner}/{repo}/readme`) and returns it to the form; nothing is saved until the author submits. Relative links point to the repository on GitHub and relative images (by file extension) to `raw.githubusercontent.com`; fenced code is left as is. 30 imports per member per hour. A README larger than the text limit is refused with a clear message. Import can be repeated; it replaces the field content after a confirmation.
- **Rendering**: Markdown is rendered without raw HTML, sanitized, links open in a new tab with `rel="noopener noreferrer nofollow"`, images over `https` only.
- **Skills**: optional, from the existing `skills` catalogue, as for missions. Shown on the project page; no on-chain link in the first slices.
- **+1**: one active +1 per member and project. No reason, no comment in the first slice. Self +1 refused (`self_vote`).
- **Rate limit**: 20 +1 actions per member in a rolling 24 hours, as for skill +1s and resource votes.
- **Withdrawal**: sets `revoked_at` in Postgres; reads ignore withdrawn +1s. On-chain, the position is redeemed.
- **Deletion**: soft delete (`deleted_at`). The project leaves the profile and lists; `/p/[id]` stops resolving; unsigned +1 steps are cancelled; signed positions stay on-chain as history, as for deleted resources.
- **Moderation**: an admin can delete any project, with the same soft delete as the owner.

---

## Data model (Postgres stays the source of truth)

**`projects`**

| Column | Notes |
| --- | --- |
| `id` | uuid |
| `owner_id` | The member who created it |
| `title`, `summary` | Moderated plain text |
| `body_markdown` | Nullable. Moderated Markdown, up to 20,000 characters |
| `github_repo_url` | Nullable, same format check as missions |
| `readme_imported_at` | Nullable. Last import from GitHub, shown as "Imported from GitHub on …" |
| `deleted_at` | Owner or admin deletion |
| `claim_triple_id`, `terms_tx_hash`, `terms_published_at` | On-chain slice (not in migration `0026_projects`) |
| `publish_attempts`, `publish_error`, `next_publish_at` | Retry state of the publisher, as on `resources` (on-chain slice) |
| `created_at`, `updated_at` | |

**`project_skills`**: link to `skills`, as `mission_skills`.

**`project_votes`**

| Column | Notes |
| --- | --- |
| `project_id`, `voter_id` | Unique together. `voter_id <> projects.owner_id` |
| `created_at`, `revoked_at` | A new +1 after a withdrawal reactivates the row |

Each +1 and withdrawal writes a `project_vote.changed` outbox event in the same transaction, one event per vote row, overwritten and reopened on each change, as `resource_vote.changed`. The member's deposit is a `member_attestations` row with `source_type = project_vote`, reconciled with `reconcileMemberPosition`.

---

## Pages

| Route | Who | Content |
| --- | --- | --- |
| `/projects` | Everyone signed in | Title "Projects" only (decision 9). Sidebar entry next to Missions |
| `/projects/[id]` | Public (slice 5) | Title, owner, summary, skills, Markdown text, +1 panel, "Continue on GitHub" at the bottom when a repository is linked. Logged out: "Sign in to give a +1" instead of the button; share metadata, `noindex` |
| `/projects/new`, `/projects/[id]/edit` | Owner | Form with the "Import README from GitHub" button |
| `/dashboard/projects` | Signed in | "My projects": the viewer's projects with edit and view links, and "Add a project" (added 2026-12-20). Linked from the dashboard's context panel, next to "My missions" |
| `/p/[id]` | Public | Alias that redirects (308) to `/projects/[id]`. The stable URL of the project atom, like `/m/[id]` and `/r/[id]` |
| Profile | Everyone | "Projects" card next to "Experience": title, summary, +1 count, link. On their own profile, the owner sees "Add a project" |

Strings go in `apps/web/messages/en.json` and `fr.json`. The page renders Markdown with `react-markdown` and `remark-gfm` (slice 1): raw HTML is escaped, unsafe URL schemes are dropped.

---

## On Intuition

Same split as ADR 0011 §2: the operator creates the terms, the member deposits.

| Product object | Atom / triple | Bytes or predicate |
| --- | --- | --- |
| Owner | Atom | Person atom of ADR 0009 (`<origin>/u/<uuid>`), unchanged |
| Project | Atom | **Only** the stable URL `<origin>/p/<project uuid>`, like missions and resources. No title, text or repository on-chain |
| What members +1 | Triple | `(person) contributedTo (project)`, the predicate missions already use ([ADR 0010](../adr/0010-experience-certifications-missions.md) §2). A +1 deposits in its vault |

- **Why `contributedTo`**: a project and a mission then read the same way on the graph ("this person worked on this"), and the predicate allows co-contributors later, each with their own claim. `createdBy` (enshrined) was considered; it says "sole creator", which co-contributors would contradict. Frozen in ADR 0011 §2c with golden-id tests, checked on testnet.
- **Why only the URL**: the text is long, editable and moderated; nothing on-chain can be edited or erased. The URL resolves to the page, so a reader of the proof still sees the project.
- **When the terms are created**: **at the first +1** (outbox event `project.terms_requested`), not at creation. Any member can create projects, so creating terms at creation would let anyone spend operator funds (about 0.2 tTRUST per project, plus the person atom the first time).
- **Flag**: `INTUITION_PROJECT_VOTES_ENABLED` gates the terms and the deposits. **On by default** (decided 2026-12-19), unlike resource votes: a project +1 is part of the profile CV. `false` keeps +1s in Postgres only.
- **Deletion**: unsigned deposits of the project's +1s are cancelled; signed positions stay on-chain as history.

---

## Delivery

| Slice | Scope | Web3 |
| --- | --- | --- |
| 1 — Projects in Postgres (**built**) | `projects`, `project_skills`, CRUD API with moderation, `/projects` (title only), sidebar entry, project page with Markdown, form, profile card, `/p/[id]` alias | None |
| 2 — README import (**built**) | API route reading the README from GitHub, button in the form, relative link rewriting, optional `GITHUB_TOKEN` for the rate limit | None |
| 3 — +1 in Postgres (**built**) | `project_votes`, rate limit, outbox events, count on the page and the profile card | None |
| 4 — On-chain +1 (**built**) | ADR 0011 §2c, project atom and claim by the operator, `project_vote` member deposits and redeems, session keys, proof links, flag | Testnet |

Slices 1 to 3 do not depend on the chain. Slice 1 can be split into an API PR and a web PR, as missions were.

---

## Open questions

1. ~~Turn the on-chain +1 on or keep it off by default?~~ **On by default** (decided 2026-12-19).
2. **Unauthenticated GitHub API**: 60 requests per hour per server IP. A token (`GITHUB_TOKEN`, no scope) raises it to 5,000. The API reads it when set (slice 2); to decide whether dev and production get one.
3. **Co-contributors**: other members listed on a project, each with their own `contributedTo` claim. Out of scope for now; the graph shape allows it.
4. **Contents of `/projects`**: list, search, most endorsed? Decided later (decision 9).
5. **Skills evidence**: should +1s on a project tagged « Ruby on Rails » show under that skill on the profile, like "Recognised through their resources"?

---

## Out of scope

- Linking a project to a mission.
- Checking that the owner really committed to the repository (GitHub API or OAuth).
- Repositories outside GitHub (GitLab, Codeberg). The field is GitHub-only, as for missions.
- Syncing the README automatically after the import.
- -1 or reasons on projects.
- Comments on projects.
