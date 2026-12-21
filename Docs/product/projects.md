# Projects — member work, endorsed on Intuition

**Status:** product decisions, 2026-12-18. **All four slices built** (pages, sidebar entry, profile card, `/p/[id]` alias, README import, +1; API contract in [web-api-integration.md](../guides/web-api-integration.md#projects-slices-14)). The +1 goes on Intuition testnet as a member deposit, **on by default** (decided 2026-12-19).  
**Builds on:** [missions.md](missions.md) (experience from a mission), [certifications.md](certifications.md) (skill +1), [resource-votes.md](resource-votes.md) and [ADR 0011](../adr/0011-member-smart-accounts.md) (members sign their own deposits).  
**On-chain shape:** [ADR 0011 §2c](../adr/0011-member-smart-accounts.md#2c-project-terms-decided-2026-12-19) (2026-12-19).

This page is the product source of truth for projects: work a member shows on their profile, outside of any mission. Slices 5 (public page), 6 (hub) and 7 (+1 by skill) are built ([Next slices](#next-slices-5-to-7-specified-2026-12-20)).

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
- **Rendering**: Markdown is rendered without raw HTML (left out, not shown as tags: READMEs often open with an HTML logo block), sanitized, links open in a new tab with `rel="noopener noreferrer nofollow"` except `#anchor` links, which stay in the page; headings get GitHub's ids so a README table of contents works; images over `https` only.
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
| `/projects` | Everyone signed in | Hub (slice 6): cards with owner, summary, skills, +1s and GitHub badge; sort "Recent" / "Most endorsed", skill filter, 24 per page, "Add a project" and "My projects". Sidebar entry next to Missions |
| `/projects/[id]` | Public (slice 5) | Title, owner, summary, skills, Markdown text, +1 panel, "Continue on GitHub" at the bottom when a repository is linked. Logged out: "Sign in to give a +1" instead of the button; share metadata, `noindex` |
| `/projects/new`, `/projects/[id]/edit` | Owner | Form with the "Import README from GitHub" button |
| `/dashboard/projects` | Signed in | "My projects": the viewer's projects with edit and view links, and "Add a project" (added 2026-12-20). Linked from the dashboard's context panel, next to "My missions" |
| `/p/[id]` | Public | Alias that redirects (308) to `/projects/[id]`. The stable URL of the project atom, like `/m/[id]` and `/r/[id]` |
| Profile | Everyone | "Projects" card next to "Experience": title, summary, +1 count, link. On their own profile, the owner sees "Add a project" |

Strings go in `apps/web/messages/en.json` and `fr.json`. The page renders Markdown with `react-markdown` and `remark-gfm` (slice 1): raw HTML is skipped, unsafe URL schemes are dropped.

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

Next slices, specified 2026-12-20 in [Next slices](#next-slices-5-to-7-specified-2026-12-20):

| Slice | Scope | Migration | Web3 |
| --- | --- | --- | --- |
| 5 — Public project page (**built**, #261) | `GET /projects/:id` without a session, page readable logged out, share metadata, `/p/<id>` resolves for anyone | None | None |
| 6 — Projects hub (**built**) | `GET /projects` (sort, skill filter, pages), `/projects` list replaces the title-only page | None | None |
| 7 — +1 by skill (**built**) | `project_vote_skills`, skills picked with the +1, per-skill counts on the page, "Recognised through their projects" on the profile | Yes | None (on-chain deposit unchanged) |

Order: 5, then 6, then 7. Each is one PR.

---

## Next slices (5 to 7), specified 2026-12-20

Today a project is a static card with a counter, and its stable URL `/p/<id>`, published on Intuition, leads anyone outside All-Aboard to the login page. These three slices make projects visible, discoverable and meaningful. The decisions below were confirmed on 2026-12-20; the rest follows rules already decided above.

### Slice 5 — Public project page

**Why.** The project atom on Intuition is only a URL (ADR 0011 §2c), chosen so that a reader of the proof "still sees the project, from All-Aboard". Behind a login wall it shows nothing. A public page also lets members share their work outside the app, which recruiting and schools need ([monetization-ideas.md](../vision/monetization-ideas.md)).

**Rules**

- `GET /projects/:id` answers without a session, like `GET /users/:id/projects` and the public profile. With a session it adds the viewer fields (`viewerHasVoted`, `viewerVoteSignature`).
- `/projects/[id]` renders for a logged-out visitor: title, owner (display name and avatar, as on the public profile), summary, skills, Markdown text, +1 count, "Continue on GitHub", proof link. No edit, delete or +1 button; instead "Sign in to give a +1", which returns to the page after login.
- `/p/<id>` keeps redirecting (308) to `/projects/<id>`, which now resolves for everyone.
- Deleted project: 404 for everyone, as today.
- Share metadata (`generateMetadata`): page title = project title, description = summary, Open Graph `type: article`, the default All-Aboard image. A generated image per project is out of scope.
- **Decided 2026-12-20:** `noindex` on project pages for now. Profiles and projects of students (some may be minors in schools) should not appear in search engines until members get a visibility setting. Sharing a link still works.
- Images inside the Markdown keep loading with `referrerPolicy="no-referrer"`, https only (slice 1).

**Changes:** API route without `preHandler: authenticate` and an optional viewer (pattern of `GET /resources/:id/votes`); web page without the login redirect; `generateMetadata`; strings. No migration.

### Slice 6 — Projects hub (`/projects`)

**Why.** The sidebar entry leads to a page with a title only (decision 9). Members have no way to discover each other's work.

**Rules**

- `GET /projects?sort=recent|top&skill=<slug or id>&page=<n>`, signed in (the hub is a community page, like `/missions`; single project pages are public, slice 5).
  - `recent` (default): newest first.
  - `top`: most active +1s first, ties by newest.
  - `skill`: projects linked to that skill.
  - 24 per page; `page` starts at 1. Deleted projects never appear; the viewer's own projects do.
- Card: title, owner (avatar, name), summary (two lines), skills, +1 count, a "GitHub" badge when a repository is linked.
- Header: sort switch ("Recent" / "Most endorsed"), skill filter (same control as missions), "Add a project" (to `/projects/new`) and "My projects" (to `/dashboard/projects`).
- Empty state: "No project yet" with "Add a project"; with a filter, "No project for this skill".
- Search by text, "trending" (+1s of the last 30 days) and featured projects are out of scope.

**Changes:** API list route (reuses `loadProjects`, which already batches owners, skills and counts; `top` needs an ordered count subquery); web page, filters in the URL like missions; strings. No migration.

### Slice 7 — +1 by skill

**Why.** A +1 says "I like this project" and nothing else. Letting the voter say which skills of the project they vouch for turns project +1s into skill evidence on the profile, the CV promise of the product. This answers open question 5.

**Rules**

- When giving a +1, the voter can tick any of the project's skills they vouch for. Ticking none gives a plain +1, as today.
- `PUT /projects/:id/vote` takes an optional body `{ skillIds?: string[] }`. Every id must be one of the project's skills, otherwise **400** `skill_not_on_project`. The list replaces the previous one. Sending the same +1 with the same skills changes nothing; changing the skills of an active +1 counts as an action for the daily limit (20).
- Withdrawing the +1 withdraws its skills with it.
- A skill removed from the project stops counting for votes that named it; the rows stay, so the skill counts again if it is added back.
- Project page: under the +1 count, one line per skill with at least one vouch, for example « TypeScript · 3 ». The voter sees their own ticked skills and can change them.
- Profile: on the validated skills card, for each skill, a separate line "Recognised through their projects: N members" (distinct voters across the owner's projects that are not deleted). Never added to peer +1 counts, the same rule as resources (decision 15 of [resource-votes.md](resource-votes.md)). A skill with project vouches but no peer +1 still appears, with only that line.
- Anyone but the owner can vouch for any skill of the project, as for the +1 itself (decided 2026-12-20).
- The `project_vote.changed` outbox payload gains `skillIds`, for a later on-chain use.

**Data model:** `project_vote_skills (vote_id, skill_id)`, unique together, cascade on the vote.

**On Intuition:** unchanged (decided 2026-12-20). The deposit stays on `(owner) contributedTo (project)`; the skills stay in Postgres, like the reason of a resource -1.

---

## Open questions

1. ~~Turn the on-chain +1 on or keep it off by default?~~ **On by default** (decided 2026-12-19).
2. **Unauthenticated GitHub API**: 60 requests per hour per server IP. A token (`GITHUB_TOKEN`, no scope) raises it to 5,000. The API reads it when set (slice 2); to decide whether dev and production get one.
3. **Co-contributors**: other members listed on a project, each with their own `contributedTo` claim. Out of scope for now; the graph shape allows it.
4. ~~Contents of `/projects`~~: list with sort and skill filter, slice 6 (specified 2026-12-20).
5. ~~Skills evidence~~: yes, through the +1 by skill, slice 7 (specified 2026-12-20).
6. ~~Indexing of public project pages~~: `noindex` until members have a visibility setting (decided 2026-12-20).
7. ~~Who can vouch for a skill~~: anyone but the owner (decided 2026-12-20). Restricting it to members who hold the skill can come later.
8. ~~Skill vouches on-chain~~: Postgres only for now (decided 2026-12-20). `(project) hasTag (skill)` claims stay an option for later.

---

## Out of scope

- Linking a project to a mission.
- Checking that the owner really committed to the repository (GitHub API or OAuth).
- Repositories outside GitHub (GitLab, Codeberg). The field is GitHub-only, as for missions.
- Syncing the README automatically after the import.
- -1 or reasons on projects.
- Comments on projects.
- Generated share images per project, text search, "trending" sort (slices 5 and 6).
