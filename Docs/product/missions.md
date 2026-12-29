# Missions — experience certifications

**Status:** product decisions, 2026-11-24. **API built** (routes, `experience.attested` publisher; contract in [web-api-integration.md](../guides/web-api-integration.md#missions-193-adr-0010)). **Web built**: `/missions`, `/missions/[id]`, `/missions/new`, `/missions/[id]/edit`, `/dashboard/missions`, the profile "Experience" card and the `/m/[id]` alias. **Slices 2 (corrections), 3 (public page), 4 (proofs next to applications), 5 (counts) and 6 (push notifications) built** ([Slices 2 to 6](#slices-2-to-6--missions-worth-posting-specified-2026-12-29)). Epic: [#193](https://github.com/AllAboard-THP/All-Aboard/issues/193).  
**Builds on:** [certifications.md](certifications.md) (skill +1, live on dev) and [ADR 0009](../adr/0009-certifications-intuition.md). Technical decisions: [ADR 0010](../adr/0010-experience-certifications-missions.md) (proposed).

This page is the product source of truth for missions. It turns the "Experience certifications (later)" section of [certifications.md](certifications.md#experience-certifications-later--do-not-implement-yet) into a spec.

---

## Why

Skill certifications say "they know this tool". Missions add "they did this work". A mentor posts a mission, picks applicants, and validates the work at the end. Each validated participant gets an **experience** certification on their profile.

With both types, the profile reads like a CV: skills and professional experience. Each line is attested by a named peer and published on Intuition, so the CV is public and hard to falsify quietly.

---

## Decisions (2026-11-24)

| # | Question | Decision |
| --- | --- | --- |
| 1 | Where does the issuer manage missions? | The personal **dashboard** (`/dashboard`), not `/mentor` |
| 2 | Several accepted applicants per mission? | **Yes, for every mission type** |
| 3 | Validation granularity | **Per participant.** Each validated participant gets their own certification |
| 4 | What goes on-chain? | **Only the mission's URL**, no title in clear (revised 2026-11-24, first answer was "with the title") |
| 5 | Pay for freelance missions | **Free-text, informative field.** No payment in the app |
| 6 | Moderation of title and description | **Yes**, same pipeline as other user content (denylist + Claude moderation) |
| — | Who can post a mission? | **Mentor accounts only**, for now |
| — | Who can apply? | **Any signed-in user**, except the mission's author |
| 7 | Cancelled mission | Accepted participants **with a deliverable link** can still be validated |
| 8 | Deliverable link required to validate? | **No, optional.** Shown on the profile when present |
| 9 | Can the author withdraw a validation? | **Yes**, like a +1: hidden in the app, stays on-chain if already published |
| 10 | Comment on validation | **Optional**, 280 characters, moderated, off-chain |

---

## Journey

1. A mentor opens `/missions` and creates a mission: type, title, description, linked skills, places, deadline, optional GitHub repository, optional pay (text).
2. The mission appears on `/missions`, a page next to the feed. Anyone can browse it and filter by type.
3. A user opens the mission and applies with a short message.
4. On their dashboard, the mentor sees the applicants of each mission and accepts or rejects them. Several applicants can be accepted, up to the number of places.
5. The participants do the work. Each one can attach a deliverable link (pull request, repository, demo).
6. The mentor validates each participant's work. Each validation creates an experience certification.
7. The certification shows on the participant's profile, next to the validated skills, with a "Proof on Intuition" link once published.

---

## Mission types

| `kind` | Example | Notes |
| --- | --- | --- |
| `personal_project` | "Help me add auth to my side project" | Repository usually attached |
| `freelance` | "Freelance front-end job, 3 weeks" | The pay field is shown here first. It is information only |
| `hackathon` | "48-hour hackathon on open data" | Many places. Start and end dates matter more than a deadline |

The list of types is an enum, so a new one means a migration. The page and the filters show one section per type.

---

## Data model (Postgres stays the source of truth)

**`missions`**

| Column | Notes |
| --- | --- |
| `id` | uuid |
| `author_id` | Must be a mentor when the mission is created |
| `kind` | `personal_project` \| `freelance` \| `hackathon` |
| `title`, `description` | Moderated. Off-chain, editable at any time |
| `github_repo_url` | Nullable. `https://github.com/<owner>/<repo>` only, checked by format |
| `compensation` | Nullable free text (decision 5) |
| `places` | Integer ≥ 1. Maximum number of accepted applicants |
| `starts_at`, `ends_at` | Nullable. Used by hackathons, optional for the other types |
| `status` | `open` → `in_progress` → `completed`, or `cancelled` |
| `created_at`, `updated_at` | |

**`mission_skills`**: link to the existing `skills` catalogue. It shows what the mission needs and lets the list be filtered by skill.

**`mission_applications`**

| Column | Notes |
| --- | --- |
| `mission_id`, `applicant_id` | Unique together. `applicant_id <> missions.author_id` |
| `message` | Moderated |
| `status` | `pending` \| `accepted` \| `rejected` \| `withdrawn` |
| `deliverable_url` | Nullable. The participant's PR, repository or demo |
| `decided_at`, `created_at` | |

**Experience certification**: one row per validated participant, in a new `experience_certifications` table ([ADR 0010](../adr/0010-experience-certifications-missions.md) §1). It reuses the on-chain columns of ADR 0009 §4 (`claim_triple_id`, `attestation_triple_id`, `tx_hash`, `published_at`, `publish_error`, `publish_attempts`) and `revoked_at`. Fields: `mission_id`, `recipient_id` (the participant), `attester_id` (the mission author), optional moderated comment, `created_at`. Unique on `(mission_id, recipient_id)`.

**Rules**

- Only an `accepted` application can be validated.
- Accepting is refused when the accepted count already equals `places`.
- Validating someone moves the mission to `in_progress` if it was `open`. The mentor closes the mission (`completed`) by hand. Closing does not validate anyone.
- A mentor who loses the mentor role keeps their missions and can still validate them. They cannot create new ones.

---

## Pages

| Route | Who | Content |
| --- | --- | --- |
| `/missions` | Everyone signed in | List with filters by type, skill and status. Next to the feed in the navigation |
| `/missions/[id]` | Public (slice 3) | Detail, repository link, "Copy the link", Apply button (or the user's application status). Logged out: "Sign in to apply"; share metadata, `noindex` |
| `/missions/new`, `/missions/[id]/edit` | Mentors | Create and edit form |
| `/dashboard/missions` → "My missions" | Mission authors | One card per mission: applicants, accept / reject, deliverable links, Validate per participant |
| `/dashboard/missions` → "My applications" | Everyone | Status of each application, deliverable link field once accepted |
| `/m/[id]` | Public | Web alias that redirects (308) to `/missions/[id]`. The stable URL of the mission atom, like `/u/[id]` for people |
| Profile | Everyone | "Experience" card next to "Validated skills": mission title, type, mentor, date, proof link |

Shipped as `/dashboard/missions`, under the dashboard entry of the sidebar (its context panel links to it). The dashboard home is still `/dashboard/demo` (student inbox). The sidebar also has a "Missions" entry next to the feed.

---

## On Intuition

Same pipeline as skill +1s ([ADR 0009](../adr/0009-certifications-intuition.md) §5): the validation writes a row and an outbox event (for example `experience.attested`) in one transaction. The publisher creates the missing atoms and triples with the operator wallet. Users sign nothing.

Shape ([ADR 0010](../adr/0010-experience-certifications-missions.md) §2):

| Product object | Atom / triple |
| --- | --- |
| Participant | Person atom, same bytes as today (`<origin>/u/<uuid>`) |
| Mission | Atom whose bytes are **only** the stable URL `<origin>/m/<uuid>` (decision 4), same approach as the person atom. No title, type or description on-chain. Frozen in `packages/blockchain` with golden-id tests |
| Claim | `(person) contributedTo (mission)`. `contributedTo` is in the `@0xintuition/predicates` registry: "The subject actor made a meaningful contribution to the object project, work, or entity" (checked 2026-11-24) |
| Validation | `(claim) attestedBy (mentor)`, the same nested triple as the skill +1 |

**Why only the URL**

- Nothing written on-chain can be edited or erased. A title can hold a confidential client name or personal data, and the mentor may want to rename the mission later.
- The URL resolves to the mission page, so another app (or a reader of the proof) still sees the title, from All-Aboard. If the mission is hidden or deleted, the URL stops showing it, but the attestation stays on-chain.
- Title, description, pay, applications and deliverable links all stay in Postgres. The title can change at any time without touching the atom.

---

## Moderation

Title, description, application messages and the optional validation comment go through `services/profanity.ts` (denylist, then Claude moderation when enabled), like help requests and +1 comments. Admins can hide a mission ([slice 2](#slice-2--corrections-built)). A hidden mission keeps the certifications already published on-chain, as with a withdrawn +1.

---

## GitHub

First slice: a repository URL on the mission and a deliverable URL on each application, checked by format only. Later: read the repository through the GitHub API (stars, language) and check that the participant's commits or pull requests are really in it before validation is allowed.

---

## Out of scope for the first slice

- Payment, escrow or invoicing. The pay field is text.
- Teams inside a hackathon. Participants are individuals.
- Posting missions without the mentor role.
- Withdrawing an experience certification on-chain. Revocation stays in Postgres, as for skills (ADR 0009 §5).
- GitHub API checks.

---

## Slices 2 to 6 — Missions worth posting, specified 2026-12-29

**Why.** Missions work from end to end, but mostly for the applicant. The person who posts sees a name and a message for each applicant, cannot share the mission outside All-Aboard, and has to come back to the board to find out that something happened. Companies, schools and associations will post here, and come back, only if All-Aboard shows them what other places cannot: **who can do the work, and who says so**. These slices use data the app already has. They add no new role: accounts for organisations are a later lot.

Slice 1 is what is already built (everything above).

### Decisions (2026-12-29)

| # | Question | Decision | Why |
| --- | --- | --- | --- |
| 11 | What is in this lot | **Proofs next to each application, a public mission page, alerts, and four corrections** | They use data the app already has |
| 12 | Push notifications for missions? Projects have none (slices 9 and 16 of [projects.md](projects.md)) | **Yes**, after the counts, as a separate slice (6) | Someone who posts one mission a month does not open the app every day. Without slice 6, the counts of slice 5 still work |
| 13 | Can search engines index mission pages? | **No for now** (`noindex`), as for projects | Sharing a link works either way, and a page already indexed is hard to take back. To decide again with organisation accounts |
| 14 | Does the applicant see their own proofs before sending? | **Yes**, exactly what the author will see | No surprise, and a good reason to ask for a +1 |
| 15 | What happens to the experiences of a mission hidden by an admin? | **They stay on the profile, without the title or the link** | The participants did the work, but the title may be what was hidden |

The other rules below were settled while writing this spec, and can be changed when it is reviewed.

### Journey

1. Sofia posts "Accessible booking form", 2 places, React and Accessibility. She copies the link and posts it on LinkedIn.
2. Marc has no account. He opens the link, reads the whole mission, and clicks "Sign in to apply". After signing up he is back on the mission.
3. Before sending, Marc reads what Sofia will see: nothing yet for React or Accessibility. He writes his message and sends it.
4. Alice applies too. Sofia gets a notification, and a count on "Missions" in the sidebar.
5. On her board, Sofia reads under Alice's name: "2 of the 2 wanted skills have a +1, from 4 people", then the detail for each skill, one validated mission and two projects. She opens Alice's profile to read who said what, and accepts her.
6. Alice reads "There is an answer to your application" on her phone. Sofia clicks "Start the mission": applications close.
7. Alice adds her deliverable link. Sofia is told, and validates the work.

### Slice 2 — Corrections (built)

It comes first: a page must be removable before it is public.

**When a mission takes applications**

Today only `status` counts, so a mission that is full or over still takes applications. One rule, computed on read in one place, for the page, the list, the board and the API:

| A mission stops taking applications when | Reason | Shown |
| --- | --- | --- |
| It is `in_progress` | `started` | "Applications are closed: the mission has started" |
| It is `completed` or `cancelled` | `closed` | The status, as today |
| Accepted participants fill every place | `full` | "Every place is taken" |
| Its end date has passed | `ended` | "This mission ended on 10 January" |

- **The last day counts in full.** The form stores midnight UTC, so comparing `ends_at` with the current time would close a mission on the morning of its last day. A mission ends when the day after `ends_at` starts, in Europe/Paris.
- A place that is free again (a participant withdraws, or the author rejects someone already accepted) opens the mission again without anyone doing anything.
- Applications already sent are kept. The author can still accept one after the start or the end date, if a place is free, as today.
- The default list leaves out missions whose end date has passed. "Show completed missions" includes them.
- On the board, an ended mission that is still `open` or `in_progress` reads: "The end date has passed. Validate the work, then mark the mission as completed."
- When a mission is completed or cancelled, applications still pending read "Mission closed" instead of "Pending". This is computed too: no new status.

**Starting a mission**

- Today a mission reads "Open" until the first validation, even with the whole team at work. The board gains **"Start the mission"** (`open` → `in_progress`), and **"Reopen applications"** the other way. The API already accepts both.
- "Start" needs at least one accepted participant in the interface. The first validation still starts the mission by itself.

**Filter by skill**

- The API already filters by skill, but the page has no control for it. `/missions` gains the same menu as the projects hub, in the address (`?skill=react`), combined with the type and "completed".
- Empty state: "No mission for React right now".

**Hiding a mission**

- [Moderation](#moderation) says that admins can hide a mission. It was not built before this slice. An admin gets "Hide this mission" on its page, with a confirmation, and "Show it again".
- Hidden: **404** for everyone but its author and admins, absent from every list, no applications. The author keeps it on their board, marked "Hidden by moderation". They can edit it, or delete it if nobody was validated. Only an admin shows it again.
- Nobody is accepted or validated while it is hidden (**409** `mission_hidden`). Validations already given stay, on the profile and on Intuition.
- On profiles, its experiences read "Mission removed by moderation", with the type, the author, the date and the proof, but neither title nor link (decision 15). The comment stays.
- `/m/<id>` leads to the 404, as ADR 0010 accepts.

**Blocks** (found while writing)

- Missions ignore blocks: someone blocked can still send a message to the author by applying. Same rule as open spots of projects: applying is refused when either one blocked the other (**403** `blocked`), and blocking withdraws the pending applications between the two. An accepted participant stays.

### Slice 3 — Public mission page (built)

**Why.** The mission atom on Intuition is only a URL (ADR 0010 §2), and that URL leads to the login page for anyone outside All-Aboard. Projects had the same defect, fixed in their slice 5.

- `GET /missions/:id` answers without a session. With one, it adds the viewer fields. An invalid token is ignored.
- `/missions/[id]` shows a visitor the title, type, status, author (name and link to the public profile), description, places, skills, pay, dates and repository. No "All missions" link, which leads to the login page.
- "Sign in to apply" leads to the login page and back. Signing up comes back to the mission too.
- Every status has a page, so that the link on a profile or on Intuition always opens. Hidden: 404.
- **"Copy the link"** for everyone, author first.
- **The number of applications is never public.** `applicationCount` is sent today to every signed-in member, although no page shows it. It goes to the author only. Accepted places stay public, and no participant is named on the page.
- Share metadata: mission title, then the first 200 characters of the description on one line. No author name, as decided for projects. The share image is the one of projects without a cover, with the title and the type.
- `noindex` (decision 13). `/missions`, the list, still needs a session.

### Slice 4 — Proofs next to each application (built)

**What the author sees**, under the applicant's name and above their message:

> **2 of the 2 wanted skills have a +1**, from 4 people
>
> - React: 3 peers · 2 people through their projects · 1 validated mission
> - Accessibility: 1 peer
> - 1 validated mission: "Recipe manager login", by Lucas, November 2026
> - 2 projects with these skills: "Bike map" (verified repository), "Recipe box"

| Line | Comes from | Rule |
| --- | --- | --- |
| Peers | `certifications` | Active +1s on this skill |
| Through their projects | `countMemberVouches` ([projects.md](projects.md), slices 7 and 10) | Distinct voters, projects owned or contributed to |
| Validated mission | `experience_certifications` | Active validations on missions that list this skill |
| Missions | The same | The 3 latest, whatever their skills, and the total. A hidden one counts, without its title, as on the profile |
| Projects | `projects`, `project_skills` | 3 at most: most wanted skills first, then newest. With the repository badge. Never a project they joined and are not credited for yet |

- **Sources are never added together**, as decided for resources (decision 15 of [resource-votes.md](resource-votes.md)) and for projects. The first line counts peer +1s only: a skill counts when it has one, and "4 people" are distinct people over the wanted skills.
- "1 validated mission" next to a skill means that a validated mission asked for it, not that its author vouched for the skill. The help text says so. A validation that names skills is an idea for a later lot.
- Nothing for a skill: "Nothing on All-Aboard yet". It does not mean that they do not know it, and the text must not suggest it.
- A mission with no skills shows the missions and the projects, whatever their skills.
- A participant already validated on this mission does not get it as a proof: the author learns nothing from it.
- Once the author has answered, the detail folds behind "See the proofs".
- Each name, comment and proof on Intuition is one click away, on the profile.
- **No score, no rank, no sorting or filtering by proofs.** Applications stay in the order they arrived. The author reads facts and decides. Beyond the red lines of [monetization-ideas.md](../vision/monetization-ideas.md), an AI system meant to filter applications or evaluate candidates is high-risk under the EU AI Act ([Annex III, point 4](https://artificialintelligenceact.eu/annex/3/)). To check with a lawyer before any automatic ranking.

**What the applicant sees**

- Above the message field: "The author will see this next to your message", then the same block (decision 14). With nothing to show: "No proof for these skills yet. A member you helped can give you a +1", with a link to their profile.
- Proofs are read when the page opens, not frozen when applying: a +1 withdrawn later disappears, a new one appears.

**Privacy.** Every item is already public on the profile. What is new is showing it to someone who chooses between people, so the apply form says it, and `/legal/privacy` names it.

**Speed.** `GET /me/missions` loads every application of up to 200 missions. Proofs are computed for `open` and `in_progress` missions only, in a fixed number of grouped queries, never one per applicant.

### Slice 5 — Counts (built)

- The "Missions" entry of the sidebar gets a count, like "Projects", and so does the "My missions board" button of `/missions`. It adds:

| For | What counts | Until |
| --- | --- | --- |
| The author | Pending applications that can still be accepted: a place is free, and the mission is neither closed nor hidden | They answer |
| The author | Deliverable links of participants not validated yet, on `open` and `in_progress` missions | They validate, or close the mission |
| The applicant | Answers not seen: accepted, not selected, work validated | They open `/dashboard/missions` |

- On the board, missions with something waiting come first, then the others by date. The order does not move while the page is open: a mission must not jump away as soon as it is answered. Within a mission, the order of applications does not change.
- "Rejected" becomes **"Not selected"** in the interface, as for projects. No reason in this lot: it comes with the commitment to answer, for organisations.
- The service worker learns to show mission notifications in this slice, although nothing sends them yet. The version in browsers today shows any other push as "New message" and opens the inbox, so it has to be replaced before slice 6.

### Slice 6 — Push notifications (built)

It reuses what the chat has (`services/push.ts`, `push_subscriptions`). Nothing new to configure.

The title of the notification is the title of the mission. The text says what happened. The service worker of slice 5 already reads these pushes (`MissionPushPayload`).

| Event | To | Text | Opens |
| --- | --- | --- | --- |
| Application received | Author | "Alice applied" | Board |
| Accepted, or not selected | Applicant | "There is an answer to your application" | Board |
| Deliverable link added or changed | Author | "Alice added a deliverable" | Board |
| Work validated | Applicant | "Your work was validated" | Board |

- **Accepted and not selected read the same.** A refusal should not show on a locked screen. Never the message, nor the comment.
- At most one push every 15 minutes per person, mission and event. The counts say the rest.
- Nothing when either one blocked the other, or when the mission is hidden.
- Nothing when nothing changed: the same answer again, the same link, or a link removed. The same answer again does not light the count of slice 5 either.
- A push that fails never makes the action fail, as in the chat.
- **Turning them off**: a "Missions" option on the profile, under "Browser notifications", on at first. The browser's permission covers the whole site, so browsers that turned notifications on for messages get these too. The button of the inbox says so ("Turn on message and mission notifications") and also shows on the board.
- No e-mail: the app cannot send any today. It becomes necessary with organisation accounts.

### Data model

| Table | Slice | Change |
| --- | --- | --- |
| `missions` | 2 | `hidden_at` (nullable), `hidden_by` (nullable, `set null` when the admin is deleted) |
| `mission_applications` | 5 | `seen_at` (nullable): when the applicant last read their answers. The migration sets it to `now()` on every row, so that old answers do not all light up at once |
| `users` | 6 | `notify_on_mission`, boolean, default `true` |

An answer is unseen when `decided_at`, or the date of the active validation, is later than `seen_at`. No table for proofs: they are read where they are.

### API

| Route | Slice | Change |
| --- | --- | --- |
| Every mission read | 2 | `Mission` gains `applicationsOpen` and `applicationsClosedReason?` (`started` \| `closed` \| `full` \| `ended`), and `hidden?` for its author and admins |
| `GET /missions` | 2 | Hidden missions left out. By default, ended ones too; `status=completed` includes them |
| `POST /missions/:id/applications` | 2 | **409** `mission_full`, `mission_ended`; **403** `blocked` |
| `POST …/decision` (accepting), `POST …/validate` | 2 | **409** `mission_hidden` |
| `PUT` / `DELETE /admin/missions/:id/hidden` | 2 | Admin: hide, show again. Doing it twice changes nothing. **403**; **404** `mission_not_found` |
| `GET /users/:id/experiences` | 2 | For a hidden mission, `mission` has only `kind`, and `hidden: true` |
| `GET /missions/:id` | 3 | Public. `applicationCount` becomes optional, for the author only, here and in the list |
| `GET /me/missions` | 4 | Each application gains `proofs?` on `open` and `in_progress` missions |
| `GET /missions/:id` | 4 | Gains `viewerProofs?`: with a session, not the author, applications open, and no application sent yet |
| `GET /me/badges` | 5 | Gains `missionApplications`, `missionDeliverables`, `missionAnswers` |
| `GET /me/mission-applications` | 5 | Each application gains `unseen?` |
| `POST /me/mission-applications/seen` | 5 | Marks the answers as seen. **204** |
| `PATCH /users/me` | 6 | `notifyOnMission` |

`proofs` and `viewerProofs` have the same shape:

```ts
type MissionProofs = {
  /** One per skill of the mission, in the order the mission lists them. */
  skills: { skill: Skill; peers: number; projectVoters: number; missions: number }[];
  /** Skills with at least one peer +1, and distinct people who gave them. */
  skillsWithPeers: number;
  peers: number;
  missions: { total: number; latest: { id?: string; title?: string; hidden?: true; author: MissionPerson; validatedAt: string }[] };
  projects: { total: number; best: { id: string; title: string; repoProof?: RepoProof }[] };
};
```

`projects.total` counts projects with at least one wanted skill, or all of them when the mission has none. An older web app keeps working during a deployment: it ignores the new fields, and shows the refusals it does not know as a generic error.

### On Intuition

Nothing changes. Hiding a mission, applying and reading proofs write nothing.

### Delivery

| Slice | Scope | Migration | Depends on |
| --- | --- | --- | --- |
| 2 — Corrections | When applications close, "Start", skill filter, hiding, blocks | Yes | |
| 3 — Public page | Public route and page, share metadata and image, "Copy the link" | None | 2: a page must be removable before it is public |
| 4 — Proofs | Board and apply form | None | 2, to know when applications are open |
| 5 — Counts | Sidebar, board order, answers seen, service worker | Yes | 2, for what can still be accepted |
| 6 — Push | Four events, profile option | Yes | 5, already live, for the service worker |

One PR each, in this order. Each one is useful alone.

### Tests

- **API, slice 2**: each reason closes applications; the last day, at 23:59 and 00:01 in Paris, in winter and in summer; a place freed opens the mission again; two members accepted at once for the last place (the lock exists, the test does not); a hidden mission is 404 for a visitor and a member, and readable by its author and an admin; no validation while hidden, and its experiences without title or link; blocks, both ways.
- **API, slice 3**: no session, an invalid token, each status; `applicationCount` absent for anyone but the author; no application, participant or message in a public response.
- **API, slice 4**: withdrawn +1s, vouches and validations left out; sources never added; the same person giving two +1s counts once; a joined but unconfirmed project left out; the number of queries is the same with 2 and with 50 applicants; `proofs` never sent to another applicant.
- **API, slices 5 and 6**: each count goes up and down with its event; old answers stay quiet after the migration; accepted and not selected send the same payload; the 15-minute limit; option off, blocks, hidden mission; a failing push leaves the application saved.
- **Web**: each reason on the page, the card and the board; the visitor's page and the way back after signing up; the block of proofs full, partial and empty; the service worker with chat, mission and unknown payloads.
- **Browser**: the journey above from end to end with two accounts and a visitor, in French and English, at 390 and 320 px.

### Out of scope

- Organisation accounts, response time and rate, a reason with a refusal (next lot).
- A validation that names skills, inviting members, a list of past participants, copying a mission (later lot).
- Hackathon teams, jury and gallery.
- Reporting a mission. Only mentors post, and an admin gives that role. To build before organisations can post.
- A deadline for applications apart from the end date.
- Pay as a structured field. Free text stays (decision 5).
- Sorting or suggesting applicants.

### Found while writing, not part of this lot

- **The profile offered "Email notifications" that do not exist.** The two boxes are gone (#325). `notify_on_comment` and `notify_on_message` stay in the database and in the API. Nothing reads the first. The second controls the chat pushes since the message requests ([connections.md](connections.md#privacy-settings)).
- **A member without a name shows the start of their e-mail address**, on public pages too (`displayNameFromUser`). It already happens on projects and profiles, and slice 3 adds the author of a mission.
