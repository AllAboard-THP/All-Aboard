# Member search: finding someone by name or by skill

**Status:** product decisions, 2026-12-30. **Both slices built**: the search by name, the setting and the question to existing members, then the search by skill. The alternatives that were set aside are in [Settled questions](#settled-questions).  
**Builds on:** [connections.md](connections.md) (crew, shared context, contact setting, blocks), [certifications.md](certifications.md) (skills and +1), [projects.md](projects.md) (teams and invitations).

This is lot 2 of the links between members. Lot 1 let two members connect; this one lets them find each other first.

---

## Why

- **Nobody can look for someone.** A profile opens only from something its owner did: a question, an answer, a project, a mission. Two classmates who have not crossed paths in the app cannot reach each other's profile, so they cannot connect. [connections.md](connections.md#settled-questions) allows a request between people with no shared history for exactly this case, but gives no way to get there.
- **A project owner can only invite people they already know.** The team page offers the people they have a conversation with ([projects.md](projects.md), slice 9).
- **Skills are vouched for, and cannot be searched.** The app knows who received a +1 in Rails. Someone who looks for a Rails partner has to open profiles one by one.

What this must not become: a list of members to browse, a ranking, or a way to list the students of a school. The app does not know its members' ages, so the rules are the same for everyone, and strict.

---

## Decisions (2026-12-30)

| # | Question | Decision |
| --- | --- | --- |
| 1 | Who can search | **Signed-in members only.** A profile stays readable without an account, by its link, as today |
| 2 | Who can be found | **Members who know about it**: new ones are told at sign-up, the others are asked first. A setting turns it off. Someone's crew always finds them |
| 3 | What is searched | **The name**, then **a skill** in slice 2. Never the e-mail, bio, school level or headline |
| 4 | What shows before typing | **Nothing.** No list of members, no "new members" |
| 5 | Order of the results | The viewer's crew, then the people they share something with, then the others. **Never by number of +1s**, nor by their date |
| 6 | What a result shows | Photo, name, headline, what the two share, and whether they are in the crew or a request waits. No number |
| 7 | What a result leads to | **The profile.** The request, the message and the project invitation are already there |
| 8 | Blocked people | **Absent for each other**, both ways, without saying so |
| 9 | Being found and being contacted | **Two separate settings.** "Nobody can contact me first" does not hide a member from the search |
| 10 | Intuition | **Nothing on-chain**, and nothing about searches is stored |

Decision 5 follows decision 8 of [connections.md](connections.md#decisions-2026-12-29): skills are vouched for by people who saw the work, and a public count would turn them into a score.

---

## Journey

1. Zoé and Bob are in the same class. They have never met in the app.
2. Bob opens "Crew". Under the title there is a field, "Find a member". He types "zoe mar" and presses Enter.
3. Two people match: Zoé Martin and Zoé Marchand. The photo and the headline tell him which one he knows. He opens her profile.
4. Nothing links them in the app yet, so "Add to my crew" asks him for a short note, as today. He sends it.
5. Zoé accepts. The next time Bob searches "zoe", she comes first, with "In your crew".
6. Carol does not want to be found. She answered "No" when the app asked her. Bob types her name: "No member matches this name". The text is the same as for a name that does not exist.
7. Alice needs someone who knows Figma for her project. On the team page she follows "Find a member", picks the skill Figma, opens a profile and uses "Invite to a project" (slice 2).

---

## Being found

### The setting

A third setting joins the "Privacy" panel of `/profile`:

> **Appear in the member search** (« Apparaître dans la recherche de membres »)  
> Members can then find you by name, or by a skill others vouched for. Your crew always finds you. Even without this option, your profile stays visible from its link and from your questions, answers and projects.

The last sentence matters: the setting closes the search, not the profile. A member who believes they are invisible would be misled.

- **New accounts** appear once their owner accepts the terms. The sign-up form and the one that follows a Google sign-in say so, above the button, with where to change it. **The form tells the API that it said so** (`searchable: true`). An account created any other way is asked like an existing one, for example during the hours between the release of the API and that of the site.
- **Existing accounts** are asked once, by a banner on the pages of the app: "Members can now find each other by name, or by a skill others vouched for. Do you want to appear in the results?", with "Yes" and "No" in the same style, since this is a consent and not a call to action. **Until they answer, they do not appear.** An account nobody uses any more therefore stays out of the results. The banner waits outside `/messages`, where a conversation takes the height of the screen. Saving another choice on `/profile` is not an answer. See [Settled questions](#settled-questions).
- **Slice 2 asks again those who had said yes.** The first texts only spoke of the name. Being found by someone who knows one's name is not the same as being listed to strangers for a skill, so the migration of slice 2 takes these answers back, and the banner returns with the full text. A "No" stays.
- **Turning it off takes effect at once.** Nothing is cached.
- **A member's own crew still finds them**, whatever the setting. Their names are on `/crew` already, and a missing result would look like someone left.
- The setting is private: neither the profile nor the API says that a member is hidden.

### Members without a name

The app shows a member without a name under the start of their e-mail address. **They never appear in the results, and the search never reads that text**: otherwise typing "j.dupont" would confirm an address. This concerns accounts opened with Google whose owner never finished signing up: every form asks for a name.

---

## Searching by name

- Each word typed must **start a word of the name**, in any order: "mar zo" finds Zoé Martin and Marie Zoller.
- **Accents, capitals, hyphens and apostrophes do not count**: "zoe" finds Zoé, "lukasz" finds Łukasz, "ndiaye" and "diaye" find N'Diaye, "jeanp" and "pierre" find Jean-Pierre.
- **Two letters at least**, all words together. "J Martin" works.
- **No tolerance for typing errors.** Close names would show people nobody asked for. The empty result says to check the spelling.
- **24 results at most, with no second page.** Beyond that: "More than 24 members match. Add a letter or the last name."
- The search runs on Enter, not at each letter. The address of the page keeps what was typed, so "Back" works after opening a profile.

### Order

1. The viewer's crew.
2. The people they share something with, by the [shared context](connections.md#shared-context), whose line shows under the name: "You worked together on *Bike map*".
3. The others.

Within each group, by name. The order needs the shared context of every match, not only of those shown, so the API reads at most 200 matches, crew first.

### When nobody matches

"No member matches this name. Check the spelling. Some members choose not to appear here." The text never changes, whether the person does not exist, is hidden, has not answered yet, or has blocked the viewer.

---

## Searching by skill

- A menu with the skills of the app, next to the name field, on `/members` and `/crew`. Either one is enough, and both can be combined: the name then gives the order.
- A member matches when their profile **already shows evidence** for that skill: a +1 not withdrawn, given to them or through a project, or a validated mission that asked for it. A skill that someone only claims in their headline does not count, nor does a mission hidden by an admin, since nobody can check what it was about. The rules of the project +1s are those of the profile (`loadVouchers`).
- The evidence is not counted in the results. The page says what "vouched for" means, and that each profile has the details.
- Same three groups as by name. Within each group, **the order changes every day**, and stays the same from one page to the next. Alphabetical order would always show the same people first, and the most recent +1 first would reward collecting them. The page says that this is not a ranking.
- 24 per page, with "Next" and no total: here there is no last name to add to narrow the list. The 200 matches read are also the limit of the list.
- When nobody matches: "No member has been vouched for in *Figma* among those who appear here.", with a link to ask all members for help.

---

## Keeping it from being misused

| Risk | Answer |
| --- | --- |
| Copying the list of members | A session is required, nothing shows before typing, 24 names per search, **30 searches a minute and 200 a day** per member, each page of a skill included. This slows a copy down; it does not make it impossible |
| Listing the students of a school or a city | Headline, bio and school level are not searched. A member can still read them on a profile |
| Finding someone who wants to stay hidden | The setting, and one text for every empty result |
| Looking for someone who blocked you | Absent, with that same text. Their public profile stays readable by its link, as today |
| Confirming an e-mail address | The search reads the name only, never the text made from the address |
| Mass requests to strangers | Unchanged: note required, 20 requests a day, the "Who can contact me first" setting |

Members are never told that someone searched for them, and searches are not stored. The privacy policy says what the search uses, who can be found and how to leave it.

---

## Data model

Migration `0060_member_search` adds two columns to `users`. Migration `0061_member_search_by_skill` only takes back the "yes" given to the first text. It comes with the new texts, so in the pull request of the site.

| Column | Notes |
| --- | --- |
| `searchable` | Boolean, **nullable**. Null: not asked yet, not found. New accounts get `true` from the form that says it, with the acceptance of the terms (`cgu_accepted_at`), not before |
| `name_search` | `tsvector` generated from `full_name`, with a GIN index. Left out of the Drizzle schema, so that no other query loads it |

The generated column needs no Postgres extension. Checked on Postgres 16 with the names quoted above:

- lowercase, then `normalize(…, NFD)` without its combining marks, which covers every accent rather than a list;
- the few letters that do not decompose: ł, ø, đ, ı, ß, œ, æ;
- the name with hyphens and apostrophes as spaces, followed by the name without them;
- the `simple` configuration, not `french`: a name has no plural and no word to skip.

The API folds what was typed the same way, and a test compares both on a list of names. The chat search keeps its own function.

---

## API

All routes need a session.

| Route | Notes |
| --- | --- |
| `GET /users?q=&skill=&page=` | `{ items, pagination: { page, limit, hasMore } }`. An item is `{ member: { id, displayName, avatarUrl?, headline? }, connection, context? }`. `connection` is `none`, `outgoing`, `incoming` or `connected`; an ignored request still reads `outgoing` for its author, and `none` for the person who ignored it. **400** `search_too_short`, `invalid_query`; **404** `skill_not_found`; **429** `rate_limited`. The viewer is never in the results |
| `PATCH /users/me` | Gains `searchable` (boolean) |
| `POST /auth/register`, `POST /auth/passkey/register/options`, `POST /legal/accept` | Take `searchable: true` from a form that says that members can find each other by name. `POST /legal/accept` never replaces an answer already given |
| `GET /auth/me` | Gains `searchable` (boolean or null), for the setting and the banner. It is not in `GET /users/:id` |

- `skill` is the slug of an active skill. A page after the first is refused without `skill`.
- The limits use the in-memory counter that repository checks already use (`createRollingLimit`).
- The shared context of the matches comes from the existing `loadSharedContexts`, in one call for all the matches read.
- Deploying the API before the web is safe: nobody appears until they read the sentence or answered the question.

---

## Pages

| Route | Content |
| --- | --- |
| `/members?q=&skill=&page=` (new) | The field and the skill menu, then the results. `noindex`. Without a session: "Sign in to find a member", like `/crew` |
| `/crew` | The same field under the title. When the crew is empty, the page now offers it first: today it only says to help someone or ask a question |
| `/projects/[id]/team` | "Find a member" next to the people the owner can invite. It leads to the profile, where "Invite to a project" already is |
| `/profile` | The setting, in the "Privacy" panel |
| Sign-up, and `/onboarding` after Google | One sentence above the button |

- No new entry in the sidebar: the search belongs to "Crew".
- A result is a row like those of `/crew`, with one link: the profile.
- Everything exists in French and English, works at 390 px wide and with the keyboard, and the number of results is announced to screen readers.

---

## Delivery

One branch and one pull request per step, API before web.

| Slice | Content | Effort |
| --- | --- | --- |
| 1: By name (**built**) | `searchable`, the question to existing members, the sentence at sign-up, `GET /users?q=`, `/members`, the field on `/crew`, the link on the team page, privacy policy | M |
| 2: By skill (**built**) | The skill list, its evidence, pages of results | S |

Slice 1 is useful alone. With it, update [connections.md](connections.md), [projects.md](projects.md), which says that there is no member search, and the [API guide](../guides/web-api-integration.md).

---

## Tests

- **Names**: every example of [Searching by name](#searching-by-name), with the database and the API giving the same folded text.
- **Who appears**: `true` yes, `false` and null no, except for their own crew. Without a name, never, even when typing the start of their address.
- **No leak**: the same response for a name that does not exist, a hidden member, one who has not answered, and a blocked one, in both directions.
- **No score**: the order does not change when a member receives more +1s, nor with their date. By skill, it is the same on every page of a given day.
- **Limits**: one letter refused, the 25th match announced but not returned, the 31st search in a minute refused.
- **Setting**: turned off, the next search no longer returns the member. The public profile response does not change.
- **Skill**: a withdrawn +1 no longer counts, nor does a mission that was not validated.
- **End to end**: a new member finds another by name, asks to connect, and finds them first once connected; an existing member answers "No" and stays absent.

---

## Settled questions

Decided on 2026-12-30, with the alternative that was set aside.

1. **Members who already have an account are asked once, and stay absent until they answer** (decision 2), rather than appearing at launch with a notice and a setting to leave. They signed up before the search existed, and some may be minors. The cost is known: results are thin during the first weeks. Look at how many have answered after a month before changing anything.
2. **Only the name is searched, not the headline** (decision 3). Many people write their school or their city there: "Promo 42" would find a whole class, for its members and for anyone else.
3. **The search by skill is part of this lot, as slice 2** (decision 3), rather than left for later. It is what this app knows and others do not, and it helps projects find people.

---

## Out of scope

- Suggestions ("people you may know") and connections in common. They tell something about other people's links, so they need their own rule.
- An invitation link or a QR code, to bring in someone who has no account. It also suits a class that signs up together, and can come next.
- Filters by school, city, level or role, and sorting by reputation.
- Search across everything in one field (questions, resources, projects, members).
- Saved searches, and alerts when a member with a given skill joins.
- Whether search engines index profiles: decided on 2026-12-27 in [projects.md](projects.md), unchanged here.
