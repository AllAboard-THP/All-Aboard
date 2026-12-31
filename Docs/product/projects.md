# Projects — member work, endorsed on Intuition

**Status:** product decisions, 2026-12-18. **All four slices built** (pages, sidebar entry, profile card, `/p/[id]` alias, README import, +1; API contract in [web-api-integration.md](../guides/web-api-integration.md#projects-slices-14)). The +1 goes on Intuition testnet as a member deposit, **on by default** (decided 2026-12-19).  
**Builds on:** [missions.md](missions.md) (experience from a mission), [certifications.md](certifications.md) (skill +1), [resource-votes.md](resource-votes.md) and [ADR 0011](../adr/0011-member-smart-accounts.md) (members sign their own deposits).  
**On-chain shape:** [ADR 0011 §2c](../adr/0011-member-smart-accounts.md#2c-project-terms-decided-2026-12-19) (2026-12-19).

This page is the product source of truth for projects: work a member shows on their profile, outside of any mission. Slices 5 (public page), 6 (hub) and 7 (+1 by skill) are built ([Next slices](#next-slices-5-to-7-specified-2026-12-20)). Slice 8 ("looking for help") is built too ([Slice 8](#slice-8--looking-for-help-specified-2026-12-22)). Co-contributors are built too: slices 9 (the team), 10 (+1 for the team) and 11 (their claims on Intuition) ([Slices 9 to 11](#slices-9-to-11--co-contributors-specified-2026-12-23)). A more visual page is built: slices 12 (demo link and reports) and 13 (cover and share image) ([Slices 12 and 13](#slices-12-and-13--a-more-visual-page-specified-2026-12-25)). A verified repository is built: slices 14 (GitHub connection and badges) and 15 (co-contributors) ([Slices 14 and 15](#slices-14-and-15--a-verified-repository-specified-2026-12-25)). Open spots, to find people for a project: slices 16 (spots, applications, confirmation) and 17 (finding one in the hub) are built ([Slices 16 and 17](#slices-16-and-17--open-spots-specified-2026-12-26)). Projects in the community feed are built: slices 18 (new projects and open spots) and 19 (updates from the team) ([Slices 18 and 19](#slices-18-and-19--projects-in-the-feed-specified-2026-12-26)). AI help for the form, which proposes the summary and the skills, is built: slice 20 ([Slice 20](#slice-20--ai-help-for-the-form-specified-2026-12-27)).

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
| `/projects` | Everyone signed in | Hub (slice 6): cards with owner, summary, skills, +1s and GitHub badge; sort "Recent" / "Most endorsed", "Looking for help" (slice 8) and skill filters, 24 per page, "Add a project" and "My projects". Sidebar entry next to Missions |
| `/projects/[id]` | Public (slice 5) | Title, owner, summary, skills, Markdown text, +1 panel, open help requests (slice 8), "Continue on GitHub" at the bottom when a repository is linked. Logged out: "Sign in to give a +1" instead of the button; share metadata, `noindex` |
| `/projects/[id]/team` | Owner, admin | Co-contributors and invitations (slice 9): invite, cancel, remove |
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
- **Checked for real on dev (2026-12-23)**: the operator created the project's terms at its first +1, and the voter's own account signed the deposit, then the redeem. The check found that the page left the signing prompt as soon as the +1 was withdrawn, so the redeem was never signed and the deposit stayed on-chain. Fixed in [#278](https://github.com/AllAboard-THP/All-Aboard/pull/278).
- **Team +1 checked for real on dev (2026-12-25)**: the operator created the co-contributor's claim at the first +1 that included them. The voter's account then made both deposits in one transaction, and took both back in another when the +1 was withdrawn.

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

Specified 2026-12-22 in [Slice 8](#slice-8--looking-for-help-specified-2026-12-22):

| Slice | Scope | Migration | Web3 |
| --- | --- | --- | --- |
| 8 — Looking for help (**built**) | `help_requests.project_id`, "Ask for help" on the project, "Looking for help" badge and hub filter, project link on the request and the feed card | Yes | None |

Specified 2026-12-23 in [Slices 9 to 11](#slices-9-to-11--co-contributors-specified-2026-12-23):

| Slice | Scope | Migration | Web3 |
| --- | --- | --- | --- |
| 9 — Team (**built**) | Invitations by the owner, consent, team shown on the project and on each profile, help requests by co-contributors | Yes | None |
| 10 — +1 for the team (**built**) | A +1 includes the whole team, vouches count for the skills each co-contributor ticked | Yes | None |
| 11 — Claims of co-contributors (**built**) | One `contributedTo` claim per co-contributor, one deposit per person | Yes | Testnet |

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
- **Decided 2026-12-20:** `noindex` on project pages for now. Profiles and projects of students (some may be minors in schools) should not appear in search engines until members get a visibility setting. Sharing a link still works. **Changed 2026-12-27:** profiles stay indexable, only project pages and the feed are closed.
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

## Slice 8 — Looking for help, specified 2026-12-22

**Why.** Projects are a showcase: people look, give a +1 and leave. Mutual help is the heart of the app, and nothing connects the two. This slice lets the owner ask for help from the project, and lets members find projects that need them. It is idea 6 of [projects-ideas.md](projects-ideas.md), and it completes the hub (idea 2).

It reuses help requests as they are instead of adding a second help system: answers, "Ask a mentor", "Resolved", moderation and the feed all apply. The loop with the CV comes for free: a member who answers can then receive a skill +1 from the owner, under the existing eligibility rule (`hasHelpedAttester`).

### Decisions (2026-12-22)

| Question | Decision |
| --- | --- |
| Scope | **A help request linked to the project.** Contribution spots (places, skills wanted, applications) wait for co-contributors (idea 7) |
| Who can link a request to a project | **The owner only.** "Looking for help" means the author needs it. Co-contributors too from slice 9 (decided 2026-12-23) |
| How long a project shows as looking for help | **30 days** after the request is created, or until it is resolved if that comes first |

### Journey

1. Alice is stuck on her project. On its page she clicks "Ask for help".
2. The help request form opens with a "For your project: Bike map" line and the project's skills as tags. She writes a title and explains the problem, or asks for a review.
3. The request appears in the feed like any other, with a link to the project. The project shows "Looking for help" on its page and in the hub.
4. Bob filters the hub on "Looking for help", opens the project, then the request, and answers.
5. Alice marks the request as resolved. The badge goes away. She can give Bob a +1 on a skill, as after any answer.

### Rules

**Active call.** A request counts as an active call for its project when it is `open`, not deleted, not flagged for moderation, and created less than 30 days ago. A project is **looking for help** when it has at least one active call. This is computed on read: no flag on the project, no scheduled job.

**Asking**

- "Ask for help" shows to the owner on the project page and on each row of `/dashboard/projects`. It leads to `/help/new?project=<id>`.
- The form shows which project the request is for, with a "Remove" control that turns it into an ordinary request. Tags are filled with the slugs of the project's skills, the format mentors' `certificationTags` use, and stay editable. The title stays empty, with a hint ("Review of my login page"): titles are unique across all help requests, so a generated one would be refused the second time.
- An unknown or deleted project, or one the viewer does not own, is ignored: the plain form opens.
- Logged out, the login link must keep the query (`returnTo=/help/new?project=<id>`). Today the form hard-codes `/help/new`.
- `POST /help-requests` takes an optional `projectId`. Unknown or deleted project: **400** `invalid_project`. Project of another member, admins included: **403** `project_not_owned`.
- Once published, the member lands on the request. A short title without a description or code normally goes to Rubberduck, when one is configured; a request for a project does not, since it calls for other members.
- The link is set at creation and does not change afterwards. A project can have several requests; there is no new limit.

**Showing**

- **Project page**, public: a "Looking for help" section above the Markdown text, listing the active calls, newest first, 5 at most: title, date, number of answers, "Urgent" when set. Each links to `/requests/<id>`, already readable without a session. No section when there is none.
- **Hub** (`/projects`): a "Looking for help" badge on the card, and a filter of the same name. `GET /projects?help=1` combines with `sort`, `skill` and `page`. Empty state with the filter: "No project is looking for help right now".
- **Profile card and `/dashboard/projects`**: the same badge.
- **Help request page and feed card**: "For the project: Bike map", linking to `/projects/<id>`. It stays after the request is resolved or older than 30 days. It is hidden when the project is deleted.

**Edge cases**

- After 30 days the request stays open in the feed; only the project stops showing it. The owner can open another one. Editing the request does not restart the 30 days.
- Reopening a resolved request (possible through the API, no button today) makes it an active call again if it is less than 30 days old.
- Deleting the project does not touch its requests: people may have answered them. Deleting a request removes it from the project.
- A request flagged for moderation does not count, even for the owner, until an admin approves it.

### Data model

`help_requests.project_id`: uuid, nullable, references `projects(id)` with `ON DELETE SET NULL`. Partial index on `(project_id, created_at)` where `project_id is not null`. Existing requests stay without a project. The journal entry's `when` must be greater than every one on `Dev` when the PR merges ([database-migrations.md](../guides/database-migrations.md)).

### API

| Route | Change |
| --- | --- |
| `POST /help-requests` | Optional `projectId`, checks above |
| `GET /help-requests/:id`, `GET /feed` | The request gains `project?: { id, title }`, absent when there is no project or it is deleted |
| `GET /projects` | `help=1` filter |
| `GET /projects`, `GET /users/:id/projects`, `GET /projects/:id` | `Project` gains `lookingForHelp: boolean` |
| `GET /projects/:id` | The project also gains `helpRequests: { id, title, createdAt, responsesCount, urgent }[]`, active calls only, 5 at most |

`lookingForHelp` is loaded in one batched query, like `countProjectVotes`. The "active call" condition lives in one place, shared by the badge, the filter and the list.

### On Intuition

Nothing. Help requests are not published, and the project's claim does not change.

### Tests

- API: owner links a request; another member and an admin get 403; unknown and deleted projects get 400; a project stops looking for help when the request is resolved, deleted, flagged or 30 days old, and starts again when it is reopened; `help=1` with `skill`, `sort` and `page`; the request loses its `project` when the project is deleted; both reads work without a session.
- Web: the form fills tags, keeps the project through login, and drops it with "Remove"; the `help` parameter in the hub URL.
- Browser: the journey above from end to end, in French and English, and at 390 px wide.

### Out of scope

- Invitations: slice 9. Open spots and applications: slices 16 and 17.
- Questions from other members about a project.
- A stored type ("review" or "help"): the title and text say it.
- Linking an existing help request to a project, or moving one to another project.
- Notifying followers or mentors of a new call.

---

## Slices 9 to 11 — Co-contributors, specified 2026-12-23

**Why.** Many projects are made by several people: school projects, hackathons, open source. Today only the member who created the page gets the credit, and the others cannot show the work on their own profile. These slices let the owner name the people they worked with. Each one confirms, shows the project on their profile, and gets their own `contributedTo` claim once someone outside the team gives the project a +1. It is idea 7 of [projects-ideas.md](projects-ideas.md) and answers open question 3.

In this section, the **team** is the owner and the co-contributors who accepted.

### Decisions (2026-12-23)

| Question | Decision |
| --- | --- |
| Who can invite | **The owner only.** They also cancel invitations and remove co-contributors |
| Consent | **The invited member accepts or declines.** Nobody appears on a project, or gets a claim on Intuition, without accepting. A co-contributor can leave at any time |
| What a +1 supports | **The whole team** at the time of the +1: one click, one deposit per person |
| Rights of a co-contributor | **Ask for help for the project**, under their own name. Editing, inviting and deleting stay with the owner. This widens the "owner only" rule of slice 8 |
| Contribution spots (places, skills wanted, applications) | **Later.** An accepted application could then add a co-contributor under the rules below |

The other rules below were settled while writing this spec, and can be changed when it is reviewed.

### Journey

1. Alice built "Bike map" with Bob. On the project she opens "Team", picks Bob among the people she has chatted with, and invites him.
2. Bob sees a count on the "Projects" sidebar entry. On `/dashboard/projects` he reads the invitation: what will be public, and what can go on Intuition. He ticks the project's skills he worked with, and accepts.
3. The project page says "By Alice, with Bob". The project shows on Bob's profile too.
4. Bob is stuck on the map tiles. He clicks "Ask for help" on the project.
5. Carol gives the project a +1 and vouches for TypeScript. The button told her that the +1 supports Alice and Bob. The count goes up by one.
6. All-Aboard creates the missing claims. Carol's account deposits on Alice's claim and on Bob's.
7. TypeScript is one of the skills Bob ticked: his profile says "Recognised through their projects: 1 member", and so does Alice's.

### Rules

**Inviting**

- The owner invites from the project's team page, among the people they have a conversation with, or from a member's profile ("Invite to a project"). Since 2026-12-30, the page also links to the [member search](member-search.md), to reach that profile.
- **5 co-contributors at most** per project. Pending invitations hold a seat, so accepting never fails because the team is full.
- **10 invitations per owner** in a rolling 24 hours, all projects together.
- An invitation has no text, so there is nothing to moderate. It expires after **30 days**, computed on read, which frees the seat.
- Invitations are private: only the owner, the invited member and admins see them.
- No push and no automatic chat message. The invited member sees a count on the "Projects" sidebar entry, the invitation at the top of `/dashboard/projects`, and a banner on the project page. After inviting, the owner gets a "Write to Bob" link to the conversation.

**Accepting or declining**

- Before accepting, the member reads: their name and photo will show on a public page, which search engines are asked not to index; the project will show on their profile; once someone gives the project a +1, the link between their profile address and the project can be written on Intuition, **where it cannot be erased, even if they leave**. The Intuition sentence is there from slice 9, so that members who accept before slice 11 have agreed to it.
- If the member had given the project a +1, accepting withdraws it, with its skills. The screen says so. The daily +1 limit never blocks this withdrawal. On-chain, it is an ordinary withdrawal, signed by the member.
- Declining tells the owner nothing more than "Declined" on the team page. A member who declined or left cannot be invited to the same project again for 30 days.

**Leaving and removal**

- A co-contributor leaves from the project page or `/dashboard/projects`. The owner or an admin can remove one. Both take effect at once: the name leaves the page, the project leaves the profile, its vouches stop counting for them.
- Their help requests for the project lose the link and become ordinary requests, so the project does not keep a call its owner cannot close. This is the one exception to "the link does not change" (slice 8).
- Former co-contributors are ordinary members again: they can give the project a +1.
- The owner cannot leave. They can delete the project. Handing a project over to someone else is out of scope.

**Rights**

| Action | Owner | Co-contributor | Pending invitation | Admin |
| --- | --- | --- | --- | --- |
| Edit the project | Yes | No | No | No |
| Delete the project | Yes | No | No | Yes |
| Invite | Yes | No | No | No |
| Cancel an invitation, remove someone | Yes | Themselves only (leave) | Themselves only (decline) | Yes |
| Ask for help for the project | Yes | Yes | No | No |
| Give a +1 | No | No | Yes, withdrawn if they accept | Yes, unless on the team |

**+1 and the team**

- A co-contributor cannot +1 the project, like the owner: **400** `self_vote`.
- A +1 supports the owner and every co-contributor on the team when it is given. The panel names them next to the button. The voter does not pick.
- The project's count stays the **number of voters**, whatever the size of the team. It is the same number on every team member's profile.
- **A +1 never extends by itself.** When someone joins later, earlier voters did not vouch for them. Those voters see "Your +1 does not include Bob" with an "Include Bob" button. It counts as one action for the daily limit. Without this rule, an owner could collect +1s and then add friends to them.
- Withdrawing the +1 withdraws it for everyone, former co-contributors included.

**Skills**

- When accepting, a co-contributor ticks which of the project's skills they worked with, possibly none. They can change them later. Otherwise a designer would be credited with TypeScript.
- "Recognised through their projects" counts, for a co-contributor, distinct voters whose active +1 includes them and vouches for a skill they ticked. The skill must still be on the project.
- For the owner nothing changes: every skill of the project counts, since they chose the list.
- A voter counts once per skill on a profile, over all the projects the member owns or contributes to. Still never added to peer +1 counts.
- Being on the same team does not open skill +1s between members. The existing eligibility rule stays.

**Showing**

- **Project page**, public: "By Alice, with Bob and Carol", each name leading to the profile. Share metadata does not name the team.
- **Team page** (`/projects/[id]/team`), owner and admins: co-contributors and invitations with their status, "Invite" (owner only), "Cancel", "Remove".
- **Hub card**: the owner, then "and 2 others" when there are co-contributors. Not "+2": beside the votes it would read as +1s.
- **Profile card**: projects the member owns or contributes to, newest first. A contributed one says "With Alice".
- **`/dashboard/projects`**: invitations, then the projects. A contributed one has "Ask for help", "View" and "Leave", without "Edit".

**Edge cases**

- **Blocked members**: inviting is refused when either one blocked the other (**403** `blocked`, as in the chat). Blocking cancels a pending invitation between the two. It does not break up an existing team: either can leave, or the owner can remove the other.
- **Project deleted**: it leaves every team member's profile, and its invitations disappear. The confirmation says how many co-contributors lose it.
- **Someone returns** after leaving or being removed: same invitation flow. The +1s that included them count again.
- **Account deleted**: the member leaves the team with it. An owner's projects go with their account, as today.
- **Minors**: the app does not know members' ages, so the rules are the same for everyone: consent first, `noindex`, only a URL on-chain, no name in share metadata.

### Data model

**`project_contributors`** (slice 9)

| Column | Notes |
| --- | --- |
| `id` | uuid |
| `project_id`, `user_id` | Unique together, cascade on both. Never the owner (checked by the API). An invitation after an earlier one reuses the row |
| `status` | `pending` \| `accepted` \| `declined` \| `cancelled` \| `left` \| `removed` |
| `invited_at` | Start of the 30-day expiry and of the daily limit |
| `status_changed_at` | Last answer, departure or removal. Start of the 30-day wait before a new invitation |
| `created_at`, `updated_at` | |
| `terms_requested_at` | Slice 11. Set when a claim is asked for: it holds one of the project's 10. Cleared if they left before it was created |
| `claim_triple_id`, `terms_tx_hash`, `terms_published_at`, `publish_attempts`, `publish_error`, `next_publish_at` | Slice 11, as on `projects` |

Indexes on `(user_id, status)` for the profile and invitations, and `(project_id, status)` for the team.

**`project_contributor_skills`** (slice 10): `(contributor_id, skill_id)`, unique together, cascade on the contributor. A member who accepted in slice 9 has none until they tick them, on the project page ("Your skills here"). Skills go with an acceptance or alone, never with a refusal. A skill removed from the project stops counting; the row stays, as for votes.

**`project_vote_contributors`** (slice 10): the co-contributors a +1 includes. The owner is always included and has no row.

| Column | Notes |
| --- | --- |
| `id` | uuid. The `source_id` of the deposit in slice 11 |
| `vote_id`, `contributor_id` | Unique together, cascade on both |
| `revoked_at` | Set when the +1 is withdrawn, cleared when it is given again |
| `created_at` | |

These rows are **kept and reopened, never deleted and recreated**. A redeem takes back the whole position an account holds on a claim, so a new row with a new id could let an old redeem take the new deposit with it.

### API

| Route | Slice | Change |
| --- | --- | --- |
| `GET /projects/:id/contributors` | 9 | Owner or admin: team and invitations, with their status, and the seats taken. Someone who declined or left is listed for the 30 days during which they cannot be invited again |
| `POST /projects/:id/contributors` | 9 | Owner: `{ userId }`. **400** `self_invite`; **403** `forbidden`, `blocked`; **404** `user_not_found`; **409** `already_invited`, `already_contributor`, `team_full`, `invitation_declined` (declined or left less than 30 days ago); **429** `rate_limited` |
| `PATCH /projects/:id/contributors/me` | 9 | The member: `{ status: "accepted" \| "declined" \| "left" }`. No invitation, or a cancelled or expired one: **409** `invitation_not_pending`. Leaving without being on the team: **409** `not_contributor`. Sending the same answer again changes nothing. Slice 10 adds `skillIds` (**400** `skill_not_on_project`), also accepted alone |
| `DELETE /projects/:id/contributors/:userId` | 9 | Owner or admin: cancels the invitation or removes the co-contributor. **404** `contributor_not_found` |
| `GET /me/badges` | 9 | Gains `projectInvitations`, the count on the "Projects" sidebar entry |
| `GET /me/project-invitations` | 9 | Pending invitations of the viewer, for the count and the dashboard |
| `GET /projects`, `GET /users/:id/projects`, `GET /projects/:id` | 9 | `Project` gains `contributors` (accepted only: id, display name, avatar), loaded in one batched query. Slice 11 adds each one's `proof` |
| `GET /projects/:id` | 9 | With a session, `viewerInvitation` when one is pending |
| `GET /users/:id/projects` | 9 | Also returns the projects the member contributes to |
| `POST /help-requests` | 9 | `projectId` accepted from the owner and co-contributors. Others still get **403** `project_not_owned` |
| `PUT /projects/:id/vote` | 9, 10 | `self_vote` for the team (9). A new +1 includes the whole team; on an active +1, `{ includeTeam: true }` adds those who joined since (10) |
| `GET /projects/:id`, vote responses | 10 | `viewerVoteMissingIds`: co-contributors the viewer's +1 does not include. For a co-contributor, `viewerContributionSkillIds`: the skills they ticked |
| `GET /me/project-invitations` | 10 | Each project comes with its skills, to tick before accepting |
| `GET /users/:id/project-skill-vouches` | 10 | Also counts projects the member contributes to |

Accepting and voting check the team inside their transaction, on a locked project row, so that a member cannot join and +1 at the same moment. Each API PR updates `openapi.yaml` and [web-api-integration.md](../guides/web-api-integration.md).

### On Intuition (slice 11)

The shape is the one of [ADR 0011 §2c](../adr/0011-member-smart-accounts.md#2c-project-terms-decided-2026-12-19): one more triple per co-contributor, `(co-contributor) contributedTo (project)`, on the same project atom. No new predicate. The slice adds a paragraph to the ADR.

- **When the claim is created**: at the **first +1 that includes the co-contributor**, by the operator, through an outbox event `project_contributor.terms_requested`. Neither the invitation nor the acceptance creates anything on-chain, so creating projects and teams still spends no operator funds. If the member left before the event is processed, nothing is created.
- **Who signs**: the voter, with one deposit per person on the team. The co-contributor signs nothing. A team of 6 makes 6 rows, under the 10 that one operation can hold, so one signature or a session key without a prompt. As with the first +1 today, a deposit waits until its claim exists.
- **Rows**: the owner's deposit stays a `project_vote` row. Each co-contributor's deposit is a `member_attestations` row with `source_type = project_vote_contributor` and the `project_vote_contributors` id, reconciled with `reconcileMemberPosition`, which holds one position per source. Session keys accept this source.
- **Proof of the voter's +1**: shown as confirmed once all its deposits are. The link leads to the deposit on the owner's claim.
- **Someone leaves**: their unsigned deposits are cancelled. The claim and the signed deposits stay as history; voters are not asked to sign anything. A voter who withdraws later redeems everything they hold for this project, this claim included. If the member returns, the cancelled deposits of active +1s are queued again.
- **Project deleted**: unsigned deposits of both sources are cancelled, signed ones stay. A withdrawal still to sign keeps its redeem (before slice 11 it was cancelled too, which left the deposit in the vault).
- **Flag**: `INTUITION_PROJECT_VOTES_ENABLED`, as for the owner's claim. `false` keeps everything in Postgres.
- **+1s given before slice 11**: their deposits for co-contributors are queued when the claim is created, at the next +1 that includes them.
- **Beyond the cap**: no claim, so no deposit either. It would wait for ever in the voter's prompt.
- **Project page**: once a co-contributor has a claim, the panel links each person's proof instead of the project's only.

**Cost on testnet**

| What | Who pays | Cost |
| --- | --- | --- |
| Project alone, first +1 | Operator | About 0.2 tTRUST (project atom, owner's claim), plus 0.1 for the owner's person atom the first time |
| Each co-contributor | Operator | About 0.1 tTRUST (claim), plus 0.1 for their person atom the first time. Once per person and project |
| A +1 on a team of 3 | Voter's sponsored balance | 0.03 tTRUST in deposits instead of 0.01, returned to their account on withdrawal, less about 1% in fees each way |

- **Cap on operator funds**: **10 co-contributor claims at most over the life of a project**, so that changing the team again and again does not create claims without end. Beyond that, co-contributors show in the app without a proof.
- A full team of 6 multiplies a voter's deposits by 6: up to 1.2 tTRUST for 20 actions in a day, against 0.2 today. It stays in the member's account as positions. The daily limit does not change on testnet; review it before mainnet.

### Delivery

| Slice | Scope | Migration | Web3 |
| --- | --- | --- | --- |
| 9 — Team | `project_contributors`, invitations, team page, accept, decline, leave, remove, names on the page, hub and profiles, help requests by co-contributors, no self +1 | Yes | None (joining can queue the withdrawal of the member's own +1) |
| 10 — +1 for the team | `project_vote_contributors`, `project_contributor_skills`, "Include Bob", vouches on co-contributors' profiles | Yes | None |
| 11 — Claims of co-contributors | Publisher columns on `project_contributors`, claims by the operator, deposits and redeems per person, proof links, cap | Yes | Testnet |

One PR each, in this order. Between 9 and 10, a +1 still supports the owner only and the page does not say otherwise; those voters can include the team once 10 is out. Each migration's journal `when` must be greater than every one on `Dev` when its PR merges ([database-migrations.md](../guides/database-migrations.md)).

### Tests

- **API, slice 9**: only the owner invites; each refusal of the table above; expired invitations free a seat; a pending invitation never appears in a public response; accepting withdraws the member's +1, also over the daily limit; co-contributor and owner get `self_vote`, a former co-contributor does not; leaving and removal hide the project from the profile and unlink their help requests; blocking cancels a pending invitation; an admin removes but does not invite; reads work without a session.
- **API, slice 10**: a +1 includes the team of that moment; someone who joins later is not included until the voter asks; withdrawal and a new +1 reuse the same rows; vouches count only ticked skills, distinct voters, and members still on the team; the project count does not change with the team's size.
- **API, slice 11**: no term is created by inviting or accepting; the first +1 that includes someone requests their claim, once; one deposit per person; withdrawal redeems them all, former co-contributors included; leaving cancels unsigned rows only; the cap of 10; the flag off. Golden-id test for a co-contributor's claim in `packages/blockchain`.
- **Web**: team page, acceptance screen with the Intuition sentence and the +1 warning, names next to the +1 button, "Include Bob", dashboard without "Edit" on contributed projects.
- **Browser**: the journey above from end to end with three accounts, in French and English, and at 390 px wide. For slice 11, a real +1 and a real withdrawal on dev, checked on the explorer.

### Out of scope

- Open spots and applications: slices 16 and 17.
- Invitation links, member search, inviting someone who has no account.
- Edit rights for co-contributors, and handing the project over to another owner.
- A role or a text per co-contributor ("design", "backend"): the ticked skills say it for now.
- Letting the voter pick which team members to support.
- Push or email notifications for invitations.
- Checking contributions against the commits of the GitHub repository: slice 15.

---

## Slices 12 and 13 — A more visual page, specified 2026-12-25

**Why.** A project page now carries real evidence: +1s, skills, a team, claims on Intuition. But it is only text, and a link to it shared on LinkedIn or Discord has no image. A visitor cannot see the project running without looking for a link in the README. These two slices let the owner show the project at a glance. It is idea 3 of [projects-ideas.md](projects-ideas.md).

### Decisions (2026-12-25)

| Question | Decision |
| --- | --- |
| What the owner adds | **A link to a live demo, and one cover image.** No gallery of screenshots: a README already shows images hosted on GitHub |
| Inappropriate images | **Published at once, with a report button.** Any member can report a project, and an admin can take the image off without deleting the project |
| Share preview without a cover | **An image with the project's title and summary**, in the colours of All-Aboard. No member name, as decided for share metadata |
| Where the cover shows | **On the project page and in the hub.** Profiles and "My projects" stay as they are |

The other rules below were settled while writing this spec, and can be changed when it is reviewed.

**Reports come first.** The cover is the first image a member publishes to visitors without an account, so the way to report and remove it ships before it. Reports are useful at once: they also cover the text and the demo link.

### Journey

1. Alice edits "Bike map". She pastes the address of her demo and saves. The page shows "See the demo ↗" with the site's name.
2. She adds a cover from her computer, sees it cropped in the form, and saves. It opens the page, and shows as a small picture in the hub.
3. She shares the link. The preview shows her cover.
4. Bob shares his own project, which has no cover. The preview shows its title and summary on an All-Aboard background.
5. Carol sees a cover that has no place there. She clicks "Report", picks a reason, and sends.
6. An admin opens "Project reports", sees the reported cover, and removes it. The page keeps its text. On the edit page the owner reads that the image was removed by moderation.

### Slice 12 — Demo link and reports (built)

**Demo link**

- Optional, owner only, in the project form. `https` only, 300 characters at most. Refused with a clear message: another scheme, a user name or password in the address, `localhost`, an IP address, a host without a dot, a `.local` or `.internal` name.
- The API **never opens the address**: no check that it answers, no preview.
- Project page: "See the demo ↗" as an outline button next to the title, with the host name written out in full so that nobody clicks blindly (in punycode when it has other letters than a to z). New tab, `rel="noopener noreferrer nofollow ugc"`.
- Hub: "Demo" next to "GitHub" in the details of the row.
- The address goes through the same moderation as the texts.

**Reports**

- "Report this project", a quiet link at the foot of the page, for any signed-in member who is not on the team. Logged out: nothing.
- Reasons: `inappropriate`, `spam`, `not_theirs` ("This is not their work"), `other`. Optional details, 1,000 characters.
- One open report per member and project (**409** `already_reported`), 10 reports per member in a rolling 24 hours.
- The team never learns who reported, nor that there was a report, unless an admin acts.
- The report keeps what was reported: title, summary, demo link and, from slice 13, the version of the cover. The page may change before an admin looks.
- `/admin/project-reports`, next to "Chat reports": open ones first, with the project, its owner, the reason and the details. Actions: "Resolve" (handled another way, for example by writing to the owner), "Dismiss", "Delete the project" (the existing soft delete, with its confirmation) and, from slice 13, "Remove the cover". A closed report can be reopened, unless its project is deleted. Deleting the project, from here or from its page, closes every open report about it.
- The admin dashboard counts the open ones under "To review".

### Slice 13 — Cover and share image (built)

**Cover**

- One image, owner only. JPEG, PNG or WebP, 5 MB at most, at least 800 × 450 pixels. What counts is the content of the file, not its name.
- The server crops it to 16:9 around the centre and stores three files: WebP 1600 × 900 for the page, WebP 480 × 270 for the hub, where a page can show 24 of them, and JPEG 1200 × 630 for previews, since several networks do not read WebP. See-through areas turn white. Over 60 million pixels, the picture is refused, however light the file. It applies the rotation and **drops all metadata**, GPS position included, as for profile photos.
- The form shows the crop before saving. No cropping tool: the owner picks another image if the centre does not work.
- Optional description of the image, 140 characters, moderated, read by screen readers on the project page. In the hub the picture is decorative (`alt=""`): the title says the rest.
- The form asks not to show a face without that person's agreement.
- On a new project, the project is created first, then the image is sent. If the image fails, the project exists and the edit page says why.
- 20 uploads per member in a rolling hour.

**Showing**

- Project page: across the reading column, above the text and the +1 panel, with its size reserved so that nothing jumps while it loads.
- Hub: a 16:9 thumbnail **on the right** of the row, beside the summary, so that every title keeps the same left edge, with or without a cover. The states stay on the line of the title. Smaller on a phone. Loaded when it comes near the screen.
- No cover: nothing, no placeholder.

**Share image**

- With a cover: the 1200 × 630 JPEG.
- Without: an image generated on request with the title (two lines at most) and the summary (two lines at most), on the dark stage of the art direction with the logo. No member name, no count, so it does not go stale. The font has Latin letters only: other scripts and emoji are left out, and a text mostly made of them is not drawn. Nothing is fetched from Google Fonts or from an emoji CDN.
- `twitter:card` becomes `summary_large_image`. The page stays `noindex`.
- The address must be absolute, and the web app does not know its own origin today. It takes it from the request (`x-forwarded-host`), always in `https` for a public name, since the last proxy behind Cloudflare says `http`: the page is rendered for each request, so nothing is cached under a wrong host.
- Networks keep their own copy of a preview. Next to "Remove the cover", the form says that the image can stay visible in previews already shared.

**Removal**

- The owner removes the cover at any time. An admin does it from a report or from the project page. From a report, only the cover that was reported: if the project shows another one since, the admin is told to look first (`cover_changed`).
- After an admin removal, the edit page tells the owner "Your cover was removed by moderation" until they add another one. They can: if it happens again, the admin deletes the project.
- Replacing, removing the cover or deleting the project deletes the files, **except a version named by an open report**, kept until the report is closed. Only admins can still read it.

### Storage and addresses

- Same choice as profile photos: local disk or R2 (`MESSAGE_MEDIA_STORAGE`), under a `projects/` prefix that `media:gc` does not touch. One name per version: `projects/{projectId}/{version}.webp`, `{version}-thumb.webp` and `{version}.jpg`.
- The web app serves covers from **its own address** (`/api/projects/{id}/cover/{version}`), relaying the API. No new variable to set on each environment, unlike `AVATAR_PUBLIC_BASE_URL`.
- `Cache-Control: private, max-age=86400`, as for photos: a shared cache must not keep serving a removed image.

### Data model

| Table | Column | Slice | Notes |
| --- | --- | --- | --- |
| `projects` | `demo_url` | 12 | Nullable |
| `projects` | `cover_version` | 13 | Nullable uuid, new at each upload. Null: no cover |
| `projects` | `cover_alt` | 13 | Nullable, 140 characters |
| `projects` | `cover_removed_at` | 13 | Set by an admin removal, cleared by the next upload |
| `project_reports` | `id`, `project_id`, `reporter_id` | 12 | Cascade on both |
| | `reason`, `details` | 12 | |
| | `snapshot_title`, `snapshot_summary`, `snapshot_demo_url` | 12 | What the reporter saw |
| | `snapshot_cover_version` | 13 | Nullable |
| | `status`, `handled_by`, `handled_at`, `created_at` | 12 | `open`, `resolved`, `dismissed`, as `chat_reports` |

Unique index on `(project_id, reporter_id)` where `status = 'open'`; index on `(status, created_at)` for the admin list.

### API

| Route | Slice | Change |
| --- | --- | --- |
| `POST /projects`, `PATCH /projects/:id` | 12, 13 | `demoUrl` (**400** `invalid_demo_url`), then `coverAlt`. `null` clears them |
| `GET /projects`, `GET /projects/:id`, `GET /users/:id/projects` | 12, 13 | `Project` gains `demoUrl?`, then `cover?: { version, alt? }`. For the owner, `coverRemovedByModeration` on `GET /projects/:id` |
| `POST /projects/:id/reports` | 12 | `{ reason, details? }`. **403** `own_project` for the team; **409** `already_reported`; **429** `rate_limited` |
| `GET /admin/project-reports?status=` | 12 | Admin |
| `PATCH /admin/project-reports/:id` | 12, 13 | `{ status, deleteProject?, removeCover? }`. **409** `cover_changed` |
| `PUT /projects/:id/cover` | 13 | Owner. **400** `invalid_image`, `image_too_small`; **413** `image_too_large`; **429** `rate_limited` |
| `DELETE /projects/:id/cover` | 13 | Owner or admin |
| `GET /projects/:id/cover/:version` | 13 | Public for the current version; `?format=thumb` for the hub, `?format=share` for the JPEG. A version kept for a report: admins only. **404** otherwise |

### On Intuition

Nothing. The project stays its URL on-chain, so changing or removing a cover never touches a claim.

### Delivery

| Slice | Scope | Migration | Web3 |
| --- | --- | --- | --- |
| 12 — Demo link and reports | `demo_url`, "See the demo", `project_reports`, "Report this project", `/admin/project-reports` | Yes | None |
| 13 — Cover and share image | Upload, crop, storage, page and hub, share image with or without a cover, admin removal | Yes | None |

One PR each, in this order.

### Tests

- **API, slice 12**: each refused address; the server never requests it; who can report, once, and the daily limit; the snapshot survives an edit; the owner sees no trace of a report; admin only for the list and the actions; deleting the project closes its reports.
- **API, slice 13**: real files (JPEG with GPS metadata, PNG, WebP, SVG and GIF refused, a renamed text file, too small, too large, a decompression bomb); both sizes and no metadata in what is stored; owner only; a replaced version answers 404, unless an open report names it, and then for admins only; local and S3 storage.
- **Web**: form errors, preview, failed image after a created project, thumbnail with and without a cover, share metadata with an absolute address behind a proxy.
- **Browser**: the journey above in French and English, at 390 and 320 px, with a slow image. The generated image with accents and with a title of 120 characters. The Docker build of the web app, where image generation needs its font and files. On dev, a real link pasted in the preview tools of LinkedIn and Discord.

### Out of scope

- A gallery of screenshots, a demo video, a cropping tool, animated images.
- Checking images automatically (see question 10).
- Covers on profiles and in "My projects".
- A share image for the other pages of the site.
- Reporting a profile, a resource or a help request.
- Checking that a demo answers, or showing it inside the page.

---

## Slices 14 and 15 — A verified repository, specified 2026-12-25

**Why.** Anyone can paste the address of any public repository. A visitor, and above all a recruiter, cannot tell whose work it is, and "This is not their work" is one of the reasons to report a project. These two slices let a member prove their link with the repository, and show that the project is alive. It is idea 5 of [projects-ideas.md](projects-ideas.md).

### Decisions (2026-12-25)

| Question | Decision |
| --- | --- |
| How a member proves it | **They connect their GitHub account.** The first idea, a link to add in the README, is dropped |
| Repository on another account (group project, school organisation) | **Two badges.** "Verified repository" when it is on the member's own account; "Verified contribution", with the number of commits, when they have commits in it |
| Over time | **Checked again every week.** The badge goes after two failed checks in a row, and the owner is told on the project page |
| Repository information | **Main language, last activity, licence.** No stars: the +1 stays the only counter |
| Where the badge shows | **Project page, hub, and "Projects" card of the profile.** No filter |
| Co-contributors | **In the next slice (15)**, each with their own commits |
| GitHub account on the public profile | **The member chooses.** Off at first |

The other rules below were settled while writing this spec, and can be changed when it is reviewed.

### What the badges say, and what they do not

| | It proves | It does not prove |
| --- | --- | --- |
| **Verified repository** | The repository is on the GitHub account of the project's owner | That they wrote all of it. A copy pushed again as a new repository looks the same |
| **Verified contribution** | GitHub attributes commits of the default branch to their account | How much they matter. The page gives the number, and the reader judges |

A **fork** is on the member's account without being their work: it never gets "Verified repository". It gets "Verified contribution" if they have commits in it, and the page says "Fork of `owner/repo`".

Commits have an author that anyone can type. It does not help a cheater: to have commits in someone else's repository, you need its maintainers to accept them.

### Journey

1. Alice opens her project "Bike map". Under the repository she reads "Prove that this repository is yours" and clicks "Connect GitHub".
2. A short text says what All-Aboard reads and keeps. She continues, GitHub asks her to confirm, and she comes back to her project.
3. The page shows "Verified repository", with the date, and "TypeScript · Last activity on 20 Dec 2026 · MIT licence". The hub and her profile show the badge too. Her other projects are checked in the next minutes.
4. Bob's project is hosted on Carol's account. He connects GitHub: his page shows "Verified contribution · 12 commits".
5. Three months later, Alice makes her repository private. The next check fails, and so does the one of the day after. The badge goes, and she reads why on her project page.
6. Alice disconnects GitHub from her profile. Every badge that came from it goes at once.

### Slice 14 — Connect GitHub, badges and repository information (built)

**Connecting**

- From the profile (`/profile`, a "GitHub" section) or from the project page, for the owner of a project with a repository.
- Standard OAuth web flow, with PKCE and **no scope**: All-Aboard can only read what is already public. No access to code, private repositories or e-mail address.
- **No token is kept.** The API reads the account's id and user name, then deletes the authorisation on GitHub. Every later check uses public data only.
- The signed `state` holds the member's id, and the callback refuses it for another session: nobody can be made to connect someone else's GitHub account.
- One GitHub account per member, and one member per GitHub account (`github_already_linked`).
- **Not a way to sign in.** Signing in stays passkey, password and Google. The account goes in its own table, so that a login query can never pick it up, as for wallets in [ADR 0012](../adr/0012-optional-wallet-link.md#4-data-model-a-separate-linked_wallets-table).
- The text before leaving for GitHub says: what is read, what is kept (id and user name), and that **"Verified repository" publicly ties the GitHub account in the repository's address to the member's name**.
- "Show my GitHub on my profile" is off at first. On: a link to `github.com/<user name>` on the public profile. The badges work either way, and "Verified contribution" never shows the user name when it is off.
- Disconnecting takes one click. The account and its proofs are deleted at once.
- The privacy page (`/legal/privacy`) names the two items kept, why, and how to delete them. The text is reviewed with the PR of the slice.

**Checking a project**

1. Read the repository. Not found: it is private, deleted or misspelt.
2. Not a fork, and its owner is the member's account: **Verified repository**. The comparison uses GitHub's numeric ids, never names, which change hands.
3. Otherwise, count the commits of the default branch attributed to the member. One or more: **Verified contribution**.
4. Otherwise, no badge. The owner reads why, and what to do: GitHub attributes a commit through its e-mail address, which must be added to their GitHub account.

| When | How |
| --- | --- |
| GitHub is connected, or the repository of a project changes | In the background, within minutes |
| The owner clicks "Check again", or comes back from GitHub to a project | At once, 10 times per member in a rolling hour |
| Every week | In the background |

- **A failed check** is a clear answer from GitHub: repository gone, or no link with the member any more. The next check comes one day later; a second failure removes the badge. A success resets the count. A check made less than a day after the first failure never counts as the second one, whoever or whatever started it: two clicks on "Check again" are not two checks a day apart, and neither is a new co-contributor joining.
- **GitHub not answering**, or its rate limit, is not a failure. The check is tried again an hour later and the badge stays.
- **At once, without a second check**: the owner changes the repository, disconnects GitHub, or another repository now answers at this address (its id is different). A freed name can be taken by anyone.
- A renamed or transferred repository keeps its id: the project's link follows it to the new address, and the proof is checked again.

**Repository information**

- For every project with a public repository, verified or not: main language, last activity (GitHub's last push), licence, "Archived", "Fork of". What GitHub does not know is left out.
- No stars, forks or open issues.

**Showing**

- Project page: the badge as a state under the title. Next to "Continue on GitHub": the badge with its date, one sentence saying what it means, then the information line.
- Hub and profile card: "Verified repository" or "Verified contribution" takes the place of "GitHub". On the profile of a co-contributor, nothing: the badge is the owner's.
- The owner alone sees "Connect GitHub", "Check again" and the reasons.
- `/admin/project-reports`: the badge, or its absence, next to the project. It helps to judge "This is not their work".

### Slice 15 — Co-contributors (built)

- The same check for each co-contributor who connected GitHub. On the project page, in brackets after their name: "12 verified commits", or "repository owner" when it is on their account.
- One check covers the whole team. It starts within minutes when a co-contributor connects GitHub, or accepts an invitation once connected.
- Accepting an invitation offers to connect GitHub, without asking for it: a panel at the top of the project page, with "Later". The offer stays under the repository. Someone already connected, or a project without a repository, sees no panel.
- A co-contributor reads under the repository, for them alone, where their own check stands and why it found nothing, as the owner does for the badge. Most often, the e-mail address of their commits is not on their GitHub account. They can "Check again", 10 times in a rolling hour.
- A co-contributor who leaves or is removed loses their proof on the project.
- The project's badge in the lists stays the one of its owner. A repository on a co-contributor's account does not verify the project for the owner, who still needs commits.
- Someone who left before connecting, or who never connects, shows nothing. The rest of the team, the owner included, never sees "not verified".

### Data model

| Table | Column | Slice | Notes |
| --- | --- | --- | --- |
| `github_accounts` | `user_id` | 14 | Primary key, cascade |
| | `github_id` | 14 | Unique, `bigint`. Durable, unlike the user name |
| | `login` | 14 | Refreshed at each weekly check |
| | `show_on_profile`, `linked_at` | 14 | `show_on_profile` is false at first |
| `project_repositories` | `project_id` | 14 | Primary key, cascade |
| | `github_repo_id`, `full_name`, `fork_of`, `language`, `license`, `pushed_at`, `archived` | 14 | As last read |
| | `checked_at`, `next_check_at`, `failures` | 14 | `next_check_at` drives the background job |
| `project_repo_proofs` | `project_id`, `user_id` | 14 | Primary key on both, cascade. The owner in slice 14, co-contributors in 15 |
| | `kind`, `commit_count` | 14 | `owner` or `contributor` |
| | `verified_at`, `checked_at`, `failures`, `failure_reason` | 14 | `verified_at`: start of the current proof |

A separate table for repositories keeps `projects` readable, and the missions that link one could use the same check later.

### API

| Route | Slice | Change |
| --- | --- | --- |
| `GET /me/github` | 14 | `{ configured, account: { login, showOnProfile, linkedAt } \| null }` |
| `GET /me/github/connect?returnTo=` | 14 | Redirects to GitHub. `returnTo`: internal path only. **429** `rate_limited` (10 per hour); **503** `github_not_configured` |
| `GET /me/github/callback` | 14 | Redirects to `returnTo` with `github=linked`, `denied`, `already_linked` or `failed` |
| `PATCH /me/github` | 14 | `{ showOnProfile }` |
| `DELETE /me/github` | 14 | **204**. Deletes the account and its proofs |
| `POST /projects/:id/repository/check` | 14 | Owner; co-contributors too since slice 15. Returns the project. **404** `repository_not_linked`; **429** `rate_limited`; **502** `github_unavailable` |
| `GET /projects`, `GET /projects/:id`, `GET /users/:id/projects` | 14 | `Project` gains `repository?` (information) and `repoProof?: { kind, commitCount?, verifiedAt }`. For the owner, `repoCheck` on `GET /projects/:id`: state and reason |
| `GET /users/:id` | 14 | `githubLogin?`, when the member shows it |
| `GET /admin/project-reports` | 14 | `project.repoProof?` |
| Contributors in every project read | 15 | `repoProof?` on each. `repoCheck` on `GET /projects/:id` for a co-contributor too, about their own proof |

The web app relays the two redirects from its own address (`/api/me/github/connect`, `/api/me/github/callback`), as for Google ([ADR 0007](../adr/0007-oauth-google-sso.md)).

### Settings

| Variable (API) | Notes |
| --- | --- |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | OAuth app, one per environment so that dev never holds the production secret |
| `OAUTH_GITHUB_CALLBACK_URL` | `https://<web host>/api/me/github/callback` |
| `WEB_APP_URL` | Origin of the web app |

- An owner of the `AllAboard-THP` organisation creates each OAuth app on GitHub, and adds the variables in Dokploy. Wildcard matching of the callback stays off.
- Without them, everything stays hidden: no section, no button, no check. The app works as today.
- The same id and secret read public data at 5,000 requests per hour, against 60 without. The README import uses them too, so **`GITHUB_TOKEN` is no longer needed** (question 2). A check costs one request, plus two at most per team member who connected GitHub.

### On Intuition

Nothing. A proof can be lost, and a claim cannot be erased. Publishing it can be discussed with the visibility setting, before mainnet.

### Delivery

| Slice | Scope | Migration | Web3 |
| --- | --- | --- | --- |
| 14 — Connect GitHub | Connection, badges, repository information, weekly check, profile option, badge in the reports | Yes | None |
| 15 — Co-contributors | Their verified commits on the project page | None | None |

One PR each, in this order. The OAuth app of dev is needed to try slice 14 for real, not to build it.

### Tests

- **API, slice 14**, with a fake GitHub: `state` of another member, expired or altered; refused consent; account already linked; authorisation deleted and token never stored or logged; owner, contributor, fork with and without commits, organisation; same name but another id; renamed repository; private repository; one failure, two failures, then a success; GitHub down and rate limited; "Check again" limit; disconnecting removes every proof; nothing about the account for other members when the profile option is off; hidden without settings.
- **API, slice 15**: each member's own proof, and who can read why there is none; a co-contributor who owns the repository; connecting before and after accepting; leaving, being removed and disconnecting; leaving or joining while GitHub is answering; joining while a badge is failing.
- **Web**: section and button states, each return from GitHub, wording of the two badges, lists with and without a badge.
- **Browser**: the journey above in French and English, at 390 and 320 px, against a fake GitHub that only answers outside production.
- **On dev**: a real account, a personal repository, a group repository and a fork.

### Out of scope

- Signing in with GitHub, or choosing a repository from a list.
- Private repositories: checking them needs an access All-Aboard does not ask for.
- GitLab, Codeberg and other hosts.
- Showing commits, contribution graphs or statistics.
- Verifying the repository of a mission.
- A "Verified" filter in the hub.

---

## Slices 16 and 17 — Open spots, specified 2026-12-26

**Why.** A project can ask for help with a problem (slice 8) and name the people who built it (slices 9 to 11), but nobody can find a project to join. The owner has to know the person already, since there is no member search. These two slices let the owner say which people the project needs, and let any member offer to join. It is the second half of idea 6 of [projects-ideas.md](projects-ideas.md).

**Not a mission.** A mission is posted by a mentor, who validates the work and gives an experience certification. An open spot is posted by any project owner, and leads to the project's team. No pay field, no deadline, no certification.

### Decisions (2026-12-26)

| Question | Decision |
| --- | --- |
| What the owner publishes | **Named spots**, 3 open at most, each with a title, a few lines and the skills wanted. A member applies to one of them |
| What accepting an application does | **The member joins the team at once.** They read and accepted the terms when applying, so there is no second step |
| When someone who joined through a spot is credited | **Once the owner confirms that they contributed.** Until then a +1 does not include them, and nothing about them goes on Intuition |

The other rules below were settled while writing this spec, and can be changed when it is reviewed.

**Why confirm.** An invitation says "I built this with Bob". A spot says "Bob would like to build this with me". The claim on Intuition reads `contributedTo` and cannot be erased, so it must not be written for someone who has done nothing yet.

### Journey

1. Alice needs a designer for "Bike map". On her project she opens "Team", then "Open a spot": "Design of the home page", three lines, and the skill Figma.
2. The project page shows the spot, and the hub shows "1 open spot" on the card. Carol filters the hub on open spots and Figma, and finds it.
3. Carol clicks "Apply". She reads what will be public and what can go on Intuition, writes a few lines, and sends.
4. Alice sees a count on the "Projects" sidebar entry. On the team page she reads Carol's message, opens her profile, and accepts.
5. Carol is on the team. The spot is filled and leaves the page. The page says "By Alice, with Bob", then "Just joined: Carol". Carol sees the answer in "My projects", and can ask for help for the project.
6. Two weeks later, the team page shows "Carol, 8 verified commits". Alice clicks "Has contributed". The page now says "with Bob and Carol", the project shows on Carol's profile, and the next +1s include her.
7. Dan gave a +1 before that. He sees "Your +1 does not include Carol" and can include her, as in slice 10.

### Slice 16 — Spots, applications and confirmation (built)

**Opening a spot**

- Owner only, from the team page. Title (3 to 80 characters), description (10 to 500), and up to 5 skills from the catalogue. They do not have to be skills of the project: a project looks for what it does not have.
- One spot is one person. For two developers, the owner opens two.
- **3 open spots at most** per project, and never more than the seats left on the team (5 co-contributors, pending invitations included). **10 spots opened per owner** in a rolling 24 hours.
- Title and description are moderated like the project's text (**422** `content_rejected`). A project report covers its spots.
- A spot shows for **30 days**, computed on read, like a help request on a project. The owner can then open it again for 30 more. They can edit it at any time, or close it.
- An open spot does not hold a seat: invitations still work. If the team fills up, the spots stop showing until a seat is free, and the team page says why.

**Applying**

- Any signed-in member who is not on the team. Logged out, "Apply" leads to the login page and back to the project.
- Before sending, the member reads the same terms as before accepting an invitation, with one more sentence: they show as "Just joined" first, and the owner confirms their contribution later. If they gave the project a +1, they read that it is withdrawn when they are accepted.
- A message of 10 to 500 characters, moderated. Only the owner and the applicant can read it.
- **10 applications per member** in a rolling 24 hours. One application per spot. Applying to two spots of the same project is allowed.
- A member with a pending invitation to this project answers it instead (**409** `already_invited`).
- Refused when either one blocked the other (**403** `blocked`). Blocking withdraws the pending applications between the two.
- The member can withdraw while it is pending, and apply again. After "Not selected", they cannot apply to the same spot again.
- An application waits **30 days**. After that the owner can no longer accept it: nobody should join a team because of something they wrote months ago. The member can send it again.

**Answering**

- The team page lists the applications by spot, oldest first: name, link to the profile, message, date, then "Accept", "Not selected" and "Write to Carol".
- **Accepting**, in one transaction on a locked project row:
  - the member joins the team, not confirmed yet;
  - the spot is filled. The other applications to it are closed, and their authors read "Spot filled";
  - the member's other applications for this project are withdrawn, and an invitation they had not answered is used;
  - their +1 on the project, if any, is withdrawn, as when accepting an invitation;
  - the skills of the spot that are also on the project are ticked for them. They can change them;
  - if they connected GitHub, the repository check of slice 15 starts.
- Refused if the team is full (**409** `team_full`).
- "Not selected" gives no reason. The applicant reads it in "My projects".
- The 30-day wait after leaving or declining an invitation (slice 9) does not apply: it protects a member from an owner who insists, and here the member asks.

**Someone who just joined**

| | Just joined | Confirmed |
| --- | --- | --- |
| Holds a seat, can leave, can be removed | Yes | Yes |
| Asks for help for the project, checks their commits | Yes | Yes |
| Gives the project a +1 | No | No |
| On the project page | "Just joined: Carol", after the team | "with Bob and Carol" |
| Counted in "and 2 others" in the hub | No | Yes |
| Project on their public profile | No | Yes |
| In "My projects" | Yes, "Just joined" | Yes |
| Included in +1s, skills recognised | No | Yes |
| Claim and deposits on Intuition | No | At the next +1 that includes them |

- **"Has contributed"** is a button of the team page, for the owner only, next to the member's verified commits when there are some (slice 15). Commits do not confirm by themselves: a designer has none, and one commit may be a typo.
- It cannot be undone. The owner can still remove the person, under the rules of slice 9.
- Confirming someone does not extend the +1s already given: voters read "Your +1 does not include Carol".
- Members who accept an **invitation** are confirmed at once, as today. Someone confirmed once stays so if they leave and come back.
- If the owner never confirms, the member can write to them, or leave. An admin does not confirm in their place.

**Telling people**

- No push and no e-mail, as for invitations. The count on the "Projects" sidebar entry adds the applications waiting for the owner, and the answers the applicant has not seen yet.
- `/dashboard/projects` gains "My applications": project, spot, date, state ("Waiting", "Accepted", "Not selected", "Spot filled", "Expired"), and "Withdraw". An answer shows there for 30 days.

**Privacy**

- Applications never show in a public response, even as a number.
- The message is erased when the application is withdrawn, not selected, or closed. It stays for an accepted one, which both can read, until the member leaves the team.

### Slice 17 — Finding a spot (built)

- **Hub card**: "1 open spot" or "2 open spots" as a state, next to "Looking for help".
- **Hub filter**: "Open spots", `GET /projects?spots=1`, combined with `sort`, `skill`, `help` and `page`. With this filter, `skill` looks at the skills **wanted by the spots** instead of those of the project, and the card names the matching spots under the summary. A project that already uses the skill, but looks for another one, does not match.
- Empty state with the filter: "No project has an open spot right now", or "No open spot for CSS right now", then how to open one.
- **Profile card and `/dashboard/projects`**: the same state.
- A project whose team is full, or whose spots are all older than 30 days, does not match. The condition lives in one place, shared by the state, the filter and the project page.

### Data model

**`project_spots`**

| Column | Notes |
| --- | --- |
| `id`, `project_id` | uuid. Cascade on the project |
| `title`, `description` | Moderated |
| `status` | `open` \| `filled` \| `closed` |
| `opened_at` | Start of the 30 days and of the daily limit. Reset when it is opened again |
| `created_at`, `updated_at` | |

Index on `(project_id, status)`. **`project_spot_skills`**: `(spot_id, skill_id)`, unique together, cascade on the spot, index on `skill_id`.

**`project_applications`**

| Column | Notes |
| --- | --- |
| `id` | uuid |
| `spot_id`, `applicant_id` | Unique together, cascade on both. Applying again reuses the row |
| `message` | Nullable: erased as described above |
| `status` | `pending` \| `accepted` \| `declined` \| `withdrawn` \| `closed` |
| `applied_at` | Start of the 30 days and of the daily limit |
| `answered_at`, `seen_at` | For the count of answers not seen yet |

Index on `(applicant_id, status)`.

**`project_contributors.confirmed_at`**: nullable. The migration sets it to `status_changed_at` for every accepted row, and for those who left or were removed after being on the team, so that nothing changes for existing teams. Everything about credit reads this column: +1s, vouches, profile, hub count, claims.

### API

| Route | Slice | Change |
| --- | --- | --- |
| `POST /projects/:id/spots` | 16 | Owner: `{ title, description, skillIds }`. **403** `forbidden`; **404** `skill_not_found`; **409** `too_many_spots`, `team_full`; **422** `content_rejected`; **429** `rate_limited` |
| `PATCH /projects/:id/spots/:spotId` | 16 | Owner: the same fields, or `{ status: "open" \| "closed" }`. A filled spot does not change: **409** `spot_filled` |
| `PUT /projects/:id/spots/:spotId/application` | 16 | The member: `{ message }`. **400** `own_project`; **403** `blocked`; **409** `spot_not_open`, `already_contributor`, `already_invited`, `already_applied`, `application_declined`; **422** `content_rejected`; **429** `rate_limited` |
| `DELETE /projects/:id/spots/:spotId/application` | 16 | The member withdraws. **404** `application_not_found` |
| `GET /projects/:id/applications` | 16 | Owner only: spots open, expired, or closed for less than 30 days, with the applications waiting. A filled spot is left out: the person is on the team |
| `PATCH /projects/:id/applications/:applicationId` | 16 | Owner: `{ status: "accepted" \| "declined" }`. **409** `application_not_pending`, `team_full` |
| `PATCH /projects/:id/contributors/:userId` | 16 | Owner: `{ confirmed: true }`. **404** `contributor_not_found`. Again changes nothing |
| `GET /me/project-applications`, `POST /me/project-applications/seen` | 16 | The member's applications; marks the answers as seen |
| `GET /me/badges` | 16 | Gains `projectApplications` (waiting for the owner) and `projectAnswers` (not seen by the applicant) |
| `GET /projects/:id` | 16 | Gains `spots` (open ones: id, title, description, skills, date), public. With a session, the viewer's own application on each |
| Every project read | 16 | `contributors` lists confirmed members only; `newContributors` the others |
| `GET /projects/:id/contributors` | 16 | Each member gains `confirmed`, `repoProof?` and, for the owner, what they wrote to join |
| `GET /users/:id/projects` | 16 | With the member's own session, also the projects they joined and are not credited for yet |
| `GET /projects` | 17 | `spots=1` filter; `Project` gains `openSpots: { id, title, skills }[]` |

An older web app keeps working during a deployment: it does not know `newContributors`, and shows those members nowhere.

### On Intuition

Nothing new. An open spot, an application and joining write nothing. A confirmed member gets their claim at the first +1 that includes them, as in slice 11, and holds one of the project's 10.

### Delivery

| Slice | Scope | Migration | Web3 |
| --- | --- | --- | --- |
| 16 — Spots, applications and confirmation | Tables, team page, project page, "My applications", counts, "Has contributed" | Yes | None (joining can queue the withdrawal of the member's own +1) |
| 17 — Finding a spot | Hub state and filter, profile card and dashboard | None | None |

One PR each, in this order. Slice 16 is useful alone: spots show on public project pages, which can be shared. Confirmation cannot wait for slice 17, otherwise the first +1 would write a claim for someone who just joined.

### Tests

- **API, slice 16**: only the owner opens, edits, closes and answers; each refusal of the tables above; 3 spots, seats left, daily limits; a spot and an application older than 30 days; accepting fills the spot, closes the others, withdraws the member's +1 and ticks the right skills; two applications accepted at once for the last seat; blocking; messages erased, and never in a public response.
- **API, confirmation**: someone who just joined is in no +1, vouch, profile or claim, and in "My projects"; confirming opens "Include Carol" and changes no earlier +1; an invitation confirms at once; leaving and coming back; teams from before the migration are unchanged.
- **API, slice 17**: the filter with `skill`, `sort`, `help` and `page`; full teams, filled, closed and expired spots left out.
- **Web**: spot form, the application dialog with its terms and the +1 warning, login and back, each state of an application, the counts.
- **Browser**: the journey above from end to end with three accounts, in French and English, at 390 and 320 px.

### Out of scope

- Pay, deadlines, working hours: a mission is the place for them.
- Suggesting spots to members from their skills, or members to owners.
- Sharing a spot on its own page. In the feed: slice 18.
- Push or e-mail notifications.
- Applying without a spot ("I would like to join"), and letting co-contributors open spots or answer.

---

## Slices 18 and 19 — Projects in the feed, specified 2026-12-26

**Why.** The feed is the page members land on after signing in, and it only holds help requests. A new project, or a spot looking for someone, is seen only by those who think of opening the hub. And once a project is published nothing moves on its page, so there is no reason to come back. These two slices bring projects to the feed, and let the team tell how the work is going. It is idea 8 of [projects-ideas.md](projects-ideas.md).

**The feed stays about mutual help.** A project takes one line at most, whatever happens in it, so questions are not pushed away. The "Unanswered" panel does not change.

### Decisions (2026-12-26)

| Question | Decision |
| --- | --- |
| Where project news shows | **Mixed into the feed**, by date, with a filter "All / Requests / Projects" |
| What counts as news | **A new project, a spot opened, an update written by the team.** No +1 milestone: it would push the projects people already know |
| Who writes an update | **The owner and the confirmed co-contributors**, each under their own name. The owner can delete any of them |
| Who sees it | **Everyone**, as the rest of the feed: project pages are already public |

The other rules below were settled while writing this spec, and can be changed when it is reviewed.

### Journey

1. Alice publishes "Bike map". The feed shows it among the help requests: "New project", its title, its summary, her name.
2. She opens a spot. The project's line moves up and now reads "Open spot: Design of the home page". There is still one line for Bike map.
3. Carol reads the feed, without having opened the hub. She opens the project and applies.
4. A month later, Carol is on the team and confirmed. On the project page she clicks "Post an update" and writes "The map now covers the whole city". The line moves up again, with her text and her name.
5. Dan, who gave a +1 in the first week, sees it in the feed and opens the page. The update is there too, with the earlier ones.
6. Bob only wants to answer questions: he clicks "Requests" and the feed is the one he knew.

### Slice 18 — Projects in the feed (built)

**One line per project.** Its news is the most recent of:

| News | Date | Text of the line |
| --- | --- | --- |
| New project | The project's creation | Its summary |
| Open spot | The spot's **creation** | The title of the spot |
| Update (slice 19) | When it was posted | The update |

- This is computed on read, from what is already stored: no event table, no job. When a spot is filled, closed or expired, or an update deleted, the line goes back to the news before it, at its date. A deleted project leaves the feed.
- "Open spot" uses the single condition of slice 17: less than 30 days old, with a seat left on the team.
- Opening a spot **again** does not move the line up: its date is the creation of the spot, not `opened_at`. Otherwise closing and opening would put a project back on top at will.
- Editing a project does not move it up either.
- Existing projects appear at the date they were created. Nothing jumps to the top on the day of the deployment.

**The line**

- The kind of news ("New project", "Open spot", "Update"), the project's title as a link to its page, then the text, cut like the preview of a request. Below: who (the owner, or the author of the update) and the date, then the project's skills.
- On the right, the states of the hub card: "Looking for help", "2 open spots", +1s. A project whose last news is an update still says that it has spots. When the news is its only open spot, the state is not repeated.
- A project icon stands where requests have their ring, which means "answered or not". No like nor bookmark: a project has its +1, on its page.

**The filter**

- "All" (default), "Requests", "Projects", above the list: `/feed`, `/feed?type=requests`, `/feed?type=projects`. It combines with the search and the pages. A second row filters requests by state ([help-requests.md](help-requests.md#finding-a-request-to-answer)).
- **Subject and tag** belong to requests. Choosing one shows requests only, and "Projects" clears them. With one of them on, "All" is not offered.
- **Search** also looks at the title and the summary of projects.
- Empty state for "Projects": "No project yet", with a link to add one. After a search: "Nothing matches this search". The page count says "publications" when both are listed, instead of "requests".
- The description of the page mentions projects.

**What does not change.** Subject pages, the mentor feed, the "Unanswered" panel and the requests on the dashboard list requests only. A help request opened for a project is still a request, with its own line.

**Fresh enough.** The web keeps the feed for a minute, for everyone. As a new request does today, publishing, editing or deleting a project, opening, changing or closing a spot, accepting an application or an invitation, and posting or deleting an update clear that copy, so that members see their own change at once. A +1 can take a minute to show.

**Search engines.** Project pages are `noindex` until members get a visibility setting (decided 2026-12-20), because some of them may be minors. That promise is also made to co-contributors.

- `/feed` becomes `noindex, follow`: it would list the title of projects and the name of their owners. Search engines still follow its links, so each help request can be found as today.
- **Public profiles stay as they are** (decided 2026-12-27): search engines can index `/users/[id]`, with the titles and summaries of the projects it lists. The visibility setting can let each member choose later.

### Slice 19 — Updates from the team (built)

**Posting**

- "Post an update" on the project page, for the owner and the **confirmed** co-contributors. Someone who joined through a spot can post once the owner has confirmed that they contributed; an invited member can as soon as they accept.
- Plain text, 10 to 500 characters, line breaks kept, no Markdown and no clickable link: the project already has its repository and demo links. Moderated like the rest (`content_rejected`).
- 3 updates per member in a rolling 24 hours, all projects together, deleted ones included.
- The author can correct the text, which is moderated again and marked "Edited". The date does not change, and the line does not move up.

**Reading**

- An "Updates" section on the project page, public, **above** the Markdown text, which can be long: the latest update, then "Earlier updates", which unfolds the others. Each with its author and date, newest first, 20 at most.
- No section when there is none; the team sees the button alone.
- The latest one can be the project's line in the feed.

**Deleting**

- The author deletes their own, even after leaving the team. The owner and an admin delete any. The text is erased at once; the row stays for the daily limit.
- Updates stay when their author leaves or is removed: they tell what happened. They go with the account of their author, or with the project.
- "Report this project" covers its updates: the copy kept with the report gains the 5 latest, since they can be deleted before an admin looks.

### Data model

Slice 18: nothing new. The feed reads `help_requests`, `projects` and `project_spots`.

**`project_updates`** (slice 19)

| Column | Notes |
| --- | --- |
| `id`, `project_id` | uuid. Cascade on the project |
| `author_id` | Cascade on the member |
| `body` | Nullable: erased when the update is deleted |
| `created_at` | Order, line in the feed, daily limit |
| `edited_at` | Nullable |
| `deleted_at` | Nullable |

Indexes on `(project_id, created_at)` where `deleted_at is null`, and on `(author_id, created_at)`. `project_reports` gains `snapshot_updates` (jsonb, nullable).

### API

| Route | Slice | Change |
| --- | --- | --- |
| `GET /feed` | 18 | `type=all`, `requests` (default) or `projects`. The answer gains `projects: FeedProject[]`. `subject` and `tag` give requests only, whatever the type |
| `GET /projects/:id` | 19 | Gains `updates`: 20 at most, newest first, public |
| `POST /projects/:id/updates` | 19 | Team, confirmed: `{ body }`. **403** `forbidden`; **404** `project_not_found`; **422** `content_rejected`; **429** `rate_limited` |
| `PATCH /projects/:id/updates/:updateId` | 19 | Its author, while on the team: `{ body }`. **403** `forbidden`; **404** `update_not_found`; **422** `content_rejected` |
| `DELETE /projects/:id/updates/:updateId` | 19 | Its author, the owner or an admin. **204**; **403** `forbidden`; **404** `update_not_found` |

`FeedProject` is `{ project: { id, title, skills, voteCount, lookingForHelp, openSpots }, news: { kind, text, date, person } }`, with `kind` = `created`, `spot` or `update`.

**Two lists, one page.** A page of the feed is cut from requests and projects sorted together. `items` keeps the requests of that page and `projects` holds its projects; the site puts them back in order by date. `items` keeps its shape and `type` defaults to `requests`, so an older site, and anything else that reads the feed, sees no change. A site ahead of the API shows requests only for a few minutes.

### On Intuition

Nothing. News and updates are not published.

### Delivery

| Slice | Scope | Migration | Web3 |
| --- | --- | --- | --- |
| 18 — Projects in the feed | New projects and open spots in the feed, filter, search, `noindex` on the feed | None | None |
| 19 — Updates from the team | Table, project page, feed, reports | Yes | None |

One PR each, in this order. Slice 18 is useful alone, with what projects already hold.

### Tests

- **API, slice 18**: one line per project; the most recent news wins; a spot filled, closed, expired or hidden by a full team gives the line back; opening again and editing do not move it; deleted projects; each `type` with search, pages and totals, no line lost or repeated between two pages; `subject` and `tag`; without `type`, the answer is the one of today.
- **API, slice 19**: who can post, correct and delete, before and after confirmation, and after leaving; daily limit with deleted updates; moderation; the text of a deleted update is nowhere; the copy in a report.
- **Web**: order of the merged list, filter links, empty states, an older API without `projects`, the copy cleared after each change, `robots` of the feed.
- **Browser**: the journey above, in French and English, at 1280, 390 and 320 px, signed in and as a visitor.

### Out of scope

- Following a project, and notifying those who gave it a +1.
- Comments, likes and images on updates.
- Automatic updates from GitHub (release, commits).
- +1 milestones, and a ranked or personal feed.
- The cover in the feed: lines stay as light as those of requests.

---

## Slice 20 — AI help for the form, specified 2026-12-27

**Built 2026-12-27, on dev and staging since 2026-12-28** ([setup](../deployment/dokploy-instance.md#agent-dev-and-staging)). The [quality check](projects-ai-help-quality.md) led to corrections, and its second round was approved on 2026-12-28, as was the text of the privacy page. Production is not decided yet.

**Why.** Adding a project asks for a title, a summary, a page and skills. The page can come from the README, but the summary is written by hand, and ten skills are easy to overlook at the bottom of a long form. A member who already wrote a README has said all of it once. This slice reads their text and proposes the summary and the skills. It is idea 9 of [projects-ideas.md](projects-ideas.md).

**Through the Agent.** `apps/agent` is the internal service meant for this ([ADR 0004](../adr/0004-agent-indexer-architecture.md)). It exists since June, but has not run anywhere since the hosting moved in October 2026, and only its moderation route calls Claude. This slice gives it its first real use, and puts it back on **dev**.

### Decisions (2026-12-27)

| Question | Decision |
| --- | --- |
| With or without AI | **With the Agent**, rather than keywords found in the text |
| Model | **Claude Haiku 5.5** (`claude-haiku-5-5`): made for short tasks like this one, about $1 for 1,000 requests ([prices](https://platform.claude.com/docs/en/about-claude/pricing) of 2026-12-27, estimated) |
| What it proposes | **The summary and the skills.** Not the title: the member names their project |
| When the Agent is off | **No button.** If it fails along the way, a message says so and the form works as before |
| Second opinion of the moderation | **Not now.** Turning the Agent on changes nothing to the moderation |

The other rules below were settled while writing this spec, and can be changed when it is reviewed.

### Journey

1. Alice adds a project and imports her README, as today. The description fills.
2. Under the description she reads "Suggest a summary and skills", and that an AI will read this text. She clicks.
3. A few seconds later the summary holds two sentences, and React and TypeScript are ticked. A line says "Suggested: a summary and 2 skills. Read them before publishing", with "Undo".
4. She rewrites half a sentence, unticks nothing, and publishes. Nothing was published before that.

### Rules

**The button**

- Under the description, when adding and when editing a project. It reads the text of that field, imported or typed, from 100 characters up; below that it is disabled, with the reason.
- **Only on a click.** Importing a README sends nothing to the AI.
- Next to it, always visible: "Your description is sent to an AI (Claude, by Anthropic), which writes a suggestion. It can be wrong." Anthropic asks products that may be used by minors to [say that an AI is at work](https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors).

**What it fills**

- **Summary**: one or two sentences, 280 characters at most, in the language of the site at that moment. When the field already has a text, the form asks before replacing it, as the README import does.
- **Skills**: from the active skills of the catalogue only, those the text shows were used. Claude quotes the words that show each one, and a skill whose quote is not in the text is dropped. They are **added** to the ticked ones, up to 10 in all; none is unticked.
- "Undo" puts back the summary and the skills as they were.
- When the text says too little, or does not present a project, it can propose no skill, or nothing: the message says so.
- The summary does not name the project: its title is just above.
- The project carries no "written by AI" mark: the member has read it, and publishes it under their name. On saving, the moderation applies as to any text.

**Limits**

- 10 requests per member in a rolling 24 hours, and 500 for the whole site, in memory like the README import. At 500 a day the cost stays around half a dollar.
- 15 seconds at most, then the form gives up and says so. The Agent stops after 13, the API after 14.
- On top of that, a **monthly spend limit** set in the Claude Console. It applies to a workspace, not to a key: the key gets a workspace of its own.

**The text is not to be trusted.** A README can come from any public repository, and can hold instructions meant for an AI. The Agent gives Claude no tool and no other data, passes the text as data, and accepts only a summary and skills of the catalogue. A summary with a web address is refused. What is left is a sentence the member reads before publishing.

**Privacy**

- Sent to Anthropic: the text of the description, the language, and the list of skills. All-Aboard adds nothing about the member: no name, e-mail or id. The text itself can hold some, such as an e-mail or the links of the repository in a README: the line next to the button says that the text is sent.
- Kept by All-Aboard: nothing before the member saves. The logs hold the duration, the size and the outcome, never the text.
- Kept by Anthropic: [deleted within 30 days](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) by default, longer when a text is flagged for breaking their rules, and [not used for training](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention) without our permission.
- Where: [stored in the United States](https://platform.claude.com/docs/en/manage-claude/data-residency), the only place Anthropic offers today, and processed in any country where it runs its models. The privacy page says so.
- The privacy page gains a paragraph on this help. The team approved its text on 2026-12-28.

### The Agent

- New route `POST /projects/suggest`: `{ text, locale, skills: { slug, label }[] }` → `{ summary, skills: slug[] }`. The API sends the catalogue; the Agent stores nothing and does not know the database.
- It calls Claude through the official SDK (`@anthropic-ai/sdk`), with a structured output whose skills are limited to the slugs it received, and a low effort. An answer that is cut, refused by Claude's safeguards or out of shape counts as a failure: nothing is shown half done. When only the summary is wrong (over 280 characters, or with a web address), the Agent asks once more, within the same 13 seconds.
- `GET /health` also says whether the Agent has a key: `{ status: "ok", ai: boolean }`.
- **The moderation stays as it is.** Today, giving the API the address of the Agent (`AGENT_URL`) would turn everything on at once. The second opinion now needs its own setting, `AGENT_MODERATION_ENABLED=true`, off by default. It replaces `MODERATION_CLAUDE_ENABLED`. Tag suggestions and answer summaries go through the Agent again. They still follow simple word rules there, without AI, so a suggested tag may differ slightly.

### API

| Route | Change |
| --- | --- |
| `GET /projects/suggestions` | Signed in: `{ available }`. True when the Agent answers and has a key, checked at most once a minute |
| `POST /projects/suggestions` | Signed in: `{ text, locale }`, 100 to 20,000 characters. **200** `{ summary, skillIds }`, `summary` null when the text says too little. **400** `invalid_body`; **429** `rate_limited`; **503** `suggestions_unavailable` |

The API checks the answer again: length, no web address, skills of the active catalogue.

### Settings

| Variable | Service | |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Agent | **Secret.** Never in the API, the site or the logs |
| `AGENT_URL` | API | Internal address of the Agent, for example `http://<agent-service>:4100`. Absent: no button |
| `AGENT_MODERATION_ENABLED` | API | `true` for the second opinion. Off by default |

**On Dokploy, by hand, on dev only**: create the Agent application from `infra/docker/Dockerfile.agent` on the branch `Dev`, port 4100, **without a public domain**; set the key; then set `AGENT_URL` on the API. The slice writes these steps in `dokploy-instance.md`, which says today that the Agent must not be recreated. Staging and production follow once the quality has been checked and the privacy text reviewed.

The slice can be merged before any of this is done: without `AGENT_URL`, nothing shows.

### Data model, Intuition

No migration. Nothing is published on Intuition.

### Tests

- **Agent**: the request sent to Claude (model, skills allowed, no tool), with a fake client; an answer cut, refused, out of shape or too slow; no key; no text in the logs.
- **API**: signed in only; limits per member and for the site; unknown and inactive skills dropped; summary too long or with an address; Agent absent, slow or in error; the moderation calls the Agent only with its own setting.
- **Web**: no button when unavailable; nothing sent before the click; summary replaced only after a yes; skills added, 10 at most; "Undo"; messages.
- **Browser**: the journey with a fake Agent, in French and English, at 1280, 390 and 320 px.
- **Quality, on dev**: 10 real READMEs, in French and English, long, short, off topic, and one that tries to give orders to the AI. Read by a person before staging.

### Out of scope

- The title, the description itself, the cover or its text.
- Suggesting on its own after an import, or for projects already published.
- Real AI for tags and answer summaries, and the second opinion of the moderation: each can follow, on the same Agent.
- Suggesting skills the catalogue does not have.

---

## Open questions

1. ~~Turn the on-chain +1 on or keep it off by default?~~ **On by default** (decided 2026-12-19).
2. ~~Unauthenticated GitHub API~~: 60 requests per hour per server IP. The OAuth app of slice 14 raises it to 5,000, so no `GITHUB_TOKEN` is needed (specified 2026-12-25). Until then, the API reads a token when set (slice 2).
3. ~~Co-contributors~~: invited by the owner, each with their own `contributedTo` claim, slices 9 to 11 (specified 2026-12-23). Open spots (places and skills wanted) follow in slices 16 and 17 (specified 2026-12-26).
4. ~~Contents of `/projects`~~: list with sort and skill filter, slice 6 (specified 2026-12-20).
5. ~~Skills evidence~~: yes, through the +1 by skill, slice 7 (specified 2026-12-20).
6. ~~Indexing of public project pages~~: `noindex` until members have a visibility setting (decided 2026-12-20). The feed follows in slice 18 (specified 2026-12-26); public profiles stay indexable (decided 2026-12-27).
7. ~~Who can vouch for a skill~~: anyone but the owner (decided 2026-12-20). Restricting it to members who hold the skill can come later.
8. ~~Skill vouches on-chain~~: Postgres only for now (decided 2026-12-20). `(project) hasTag (skill)` claims stay an option for later.
9. **Accepting without Intuition**: should a co-contributor, or an owner, be able to show a project and refuse the on-chain claim? Not in slices 9 to 11: accepting covers both. To decide with the visibility setting (question 6), before mainnet.
10. **Checking cover images automatically**: they are published at once, with reports (decided 2026-12-25). Text moderation does not read images, and the agent that could (Claude) is not deployed on dev. To decide again before opening All-Aboard to schools.

---

## Out of scope

- Linking a project to a mission.
- Repositories outside GitHub (GitLab, Codeberg). The field is GitHub-only, as for missions.
- Syncing the README automatically after the import.
- -1 or reasons on projects.
- Comments on projects.
- Text search, "trending" sort (slices 5 and 6). Generated share images come with slice 13.
