# Connections — message requests, crew and blocking

**Status:** product decisions, 2026-12-29. **All four slices built**: message requests, contact setting and blocking, connections, and the crew at the right moment. The alternatives that were set aside are in [Settled questions](#settled-questions).  
**Builds on:** [messaging-essentials.md](messaging-essentials.md) (reports, blocks, live inbox, push), [certifications.md](certifications.md), [missions.md](missions.md), [projects.md](projects.md) (teams, invitations, open spots).

This page covers lot 1 of the links between members: who can write to whom, how two members connect, and what a block cuts. Member search, suggestions, a notification centre and "ask my crew first" come in later lots ([Out of scope](#out-of-scope)).

In the app, a member's connections are their **crew** (« équipage » in French). The code and the API say `connection`.

---

## Why

- **The chat was open to everyone.** Before slice 1, any signed-in member could open a conversation with any other and send as many messages, images and videos as they liked (`POST /conversations`). The only protection was to block afterwards. The conversation even appeared in the other person's inbox before the first message was written.
- **Good exchanges leave no trace.** Alice answers Bob's question, they get along, and the app gives them no way to stay in touch except the chat history.
- **A block was hard to reach.** Before slice 2, it existed only inside a conversation, and nothing listed the people a member had blocked.

What makes this different from adding friends elsewhere: All-Aboard already knows who helped whom, who worked on which mission and who built what together. A request can therefore say **why** two people know each other, instead of showing only a name.

---

## Decisions (2026-12-29)

| # | Question | Decision |
| --- | --- | --- |
| 1 | Kind of link | **Mutual, by request.** No one-way follow in this lot |
| 2 | Who can ask to connect | **Any signed-in member.** With no shared history in the app, a note is required |
| 3 | What a request shows | The **shared context**: a project, a mission or a help request the two have in common |
| 4 | Where a stranger's message goes | A separate **Requests** tab, with no push and no "Seen" |
| 5 | Who counts as a stranger | Anyone the recipient has not **chosen to deal with**. Answering someone's question does not open their inbox |
| 6 | How much a stranger can write | **One text message** of 500 characters, until the recipient replies or accepts |
| 7 | Saying no | **"Ignore"**, which the sender never sees. Blocking stays a separate, stronger action |
| 8 | Effect on the CV | **None.** A connection gives no right to a +1, no weight in a vote, and no public count |
| 9 | Intuition | **Nothing on-chain.** The `follow` predicate exists, but a published relationship cannot be erased |
| 10 | Conversations that already exist | **Unchanged.** None moves to the Requests tab |
| 11 | Name in the app | **"Crew"**, « Équipage » in French |

Decision 8 protects the promise of the profile: skills are vouched for by people who saw the work, not by friends. The red lines in [monetization-ideas.md](../vision/monetization-ideas.md#red-lines) say the same about money.

---

## Journey

1. Bob asks a question about Rails. Alice, whom he does not know, answers it.
2. Alice writes to Bob. Bob has not dealt with her yet, so her message waits under "Requests", with the line "Answered your question *N+1 queries in Rails*". He gets no push.
3. Bob opens it. Alice does not see that he read it. He replies, which accepts the request, and the conversation moves to his inbox.
4. The answer worked. Bob marks his question as resolved, and next to Alice's answer he finds "Add to my crew". He sends the request without a note.
5. Alice sees a count on "Crew" in the sidebar. The request reads "You answered their question *N+1 queries in Rails*". She accepts. Each is now in the other's crew.
6. Carol, whom nobody knows, sends Bob an advertising link. It arrives as plain text in "Requests". She cannot send a second message. Bob ignores it, and she still reads "Waiting for Bob to reply".

---

## Message requests

### When a message goes straight to the inbox

One principle: **the recipient acted first**. A message from a sender goes to the recipient's inbox when at least one line is true. Otherwise it is a request.

| Case | Condition |
| --- | --- |
| Connected | The two are in each other's crew |
| Already talking | The recipient has written in this conversation, or accepted it |
| Help | The recipient answered one of the sender's help requests |
| +1 | The recipient gave the sender an active skill +1 |
| Mentor help | The sender is a mentor, and the recipient has an open help request with `mentor_help_requested` |
| Mission | The recipient applied to a mission of the sender (not withdrawn), or accepted the sender's application to theirs |
| Project | Both are on the same team; or the recipient applied to a spot on the sender's project (not withdrawn); or the recipient invited the sender (invitation pending) |
| Admin | The sender is an admin |

- The sender's own actions never count: answering someone's question, inviting them to a project or applying to their spot is not enough. Otherwise one short answer would be a way around the filter. The [context line](#shared-context) tells the recipient about it instead.
- Deleted and flagged content does not count.
- The rule lives in one function (`services/message-requests.ts`), evaluated when the conversation is created, on each message sent as a request, and when either person loads their inbox or the thread. A pending request therefore opens by itself once the recipient has acted.

### What the sender can do

- Send **one text message, 500 characters at most**. No image, PDF, voice or video, so nobody receives an unwanted picture.
- Read "Waiting for Bob to reply" in place of the composer.
- Delete their message, and then write another. They cannot edit it while it waits.
- Start **10 message requests** in a rolling 24 hours. Messages that go straight to an inbox do not count.

They are never told whether the message was read, ignored or left alone. "Seen" and "typing" are not sent to them until the request is accepted.

### What the recipient can do

- See the request in the **Requests** tab of `/messages`: name, photo, context line, message, date. The tab carries its own count. The badge on "Messages" in the sidebar counts the inbox only.
- **Accept**, or simply reply, which accepts. The conversation moves to the inbox and the sender can write normally.
- **Ignore**. The conversation leaves the tab and stays under "Ignored", at the bottom of it, where it can still be accepted. An ignored conversation opens again only if the recipient writes, accepts, or connects with the sender.
- **Report** or **block**, with the actions the chat already has.
- Links in a request are plain text, as everywhere in the chat today. If the chat makes links clickable later, requests must stay plain.

Reactions are available only after accepting. Pending and ignored conversations are left out of the recipient's chat search.

### Conversations nobody has written in

Today, clicking "Write to Bob" puts an empty conversation in Bob's inbox. When the message would be a request, the conversation stays invisible to Bob until it contains a message.

---

## Connections

### Asking

- From a member's public profile: "Add to my crew", under the header, with what the two share. Beside "Write to Alice" there was no room left for the name.
- From a help request its author has marked as resolved: the same action next to each answer, beside the existing link to give a +1. Once asked, it reads "Crew request sent", then "In your crew". It shows nothing when the author cannot ask, for example because the helper takes no requests.
- With an optional **note** of 200 characters at most. **Without shared context the note is required**, 20 characters at least. It goes through the same moderation as an application to a mission or a spot (**422** `content_rejected`).
- **20 requests per member** in a rolling 24 hours.
- **Crossed requests connect.** If Alice has asked Bob and Bob asks Alice, they are connected at once, even if Bob had ignored her request. Both notes are kept, in order.

### Answering

- Requests received are on `/crew`, those with a shared context first, then the newest.
- **Accept**: both are connected, and any message request between them is accepted too. The note becomes the requester's first message in their conversation, so it is not lost and the exchange can start. It does not count as unread for the person who accepted: they have just read it. Without a note, no conversation is created. The requester sees the new connection on `/crew`, with a count on the sidebar entry until they open the page.
- **Ignore**: the request leaves the page. The requester keeps reading "Waiting". The recipient can still accept from the requester's profile until the request expires.

### Not insisting

- A request expires **30 days** after it was sent, computed on read. The requester then reads "No answer", for 30 more days, before it leaves their list.
- The same person can ask the same member **once every 30 days**, cancelled requests included. The other person has their own limit: they can ask at any time.
- After **two requests in a row without an acceptance**, the requester cannot ask that person again. The other person still can.
- These rules are the same for an ignored request and for an unopened one, so they do not give away which it was.
- An accepted request leaves nothing behind: if the connection is removed later, either person can ask again at once.

### Leaving

- Either person can remove the other from `/crew` or from their profile, after a confirmation. It takes effect for both. The other person is not told, but the profile offers "Add to my crew" again.
- The conversation stays in both inboxes, and both can still write.
- Nothing else changes: +1s, project teams and missions are independent of connections.

### Shared context

The line shown on connection requests, message requests and the profile. The first group that applies wins, with its most recent item:

| Order | Condition | Text |
| --- | --- | --- |
| 1 | Both on the team of a project, owner included | "You worked together on *Bike map*" |
| 2 | Same mission: its author and an accepted applicant, or two accepted applicants | "You took part in the mission *Open data hackathon*" |
| 3 | One answered the other's help request | "Answered your question *…*" or "You answered their question *…*" |

- It is computed when read and never stored, so a deleted project or question, or a mission hidden by an admin, disappears from it.
- Only the two people concerned see it.
- It uses only content the viewer can already open, and never pending invitations or applications.

---

## Privacy settings

Two settings on `/profile`, saved with `PATCH /users/me`.

| Setting | Values | Default |
| --- | --- | --- |
| **Who can contact me first** (message requests, built; connection requests, slice 3) | Everyone · People I share something with · Nobody | Everyone |
| **Who sees my crew** | Only me · My crew | Only me |

- "People I share something with" uses the [shared context](#shared-context).
- "Nobody" stops requests only. People the member has dealt with still write to them under the ["acted first"](#when-a-message-goes-straight-to-the-inbox) rule. The member can still ask others to connect, and those people can answer.
- A restricted profile says so ("Bob only accepts messages from people they have already met on All-Aboard") instead of failing after the click. The text is the same for the last two values, so it does not tell which one Bob chose.
- Changing the setting does not touch requests already received. A sender who deletes their request and writes another one starts again: the setting applies.
- The setting is private: it is not in the public profile.
- **A link shows to a third person only if both ends allow it.** If Alice shows her crew and Bob does not, Alice's list leaves Bob out, without saying that someone is missing. When nobody can be shown, the card is hidden for the same reason.
- "My crew" therefore has two effects, and the setting says both: my crew sees my list, and I may appear in the list of someone who shows theirs, to people who are not in my crew.
- Someone reading Alice's list does not see themselves in it, nor anyone with a block between them.
- No profile shows a number of connections, whatever the setting. A count invites collecting contacts, and would look like a score next to the skills.

Since slice 1, `users.notify_on_message` turns the chat pushes on or off: "Private messages" on `/profile`, next to the mission notifications. It used to be a box for e-mails that were never sent, and nothing read it. The migration set it back to "yes" for everyone, so that nobody who had turned the bell on lost their pushes.

---

## Blocking

Blocking keeps its current rules: either person can block, only the blocker can unblock, and the conversation stays readable. This lot widens what it cuts.

| Between the two members | Today | With this lot |
| --- | --- | --- |
| Messages, annotations, new conversations | Refused | Same |
| Pending project invitations, applications to a spot or a mission | Cancelled | Same |
| Existing project team, participant accepted on a mission | Kept | Same |
| Connection | — | Removed (built) |
| Pending connection request, either way | — | Cancelled, note erased (built). A new one is refused (**403** `blocked`) |
| Pending message request received by the blocker | — | Moves to "Ignored" |

- **From the profile** (built): "Block" in a menu next to "Write to", so nobody has to open a conversation to block someone. "Report" is in the same menu when there is something to report: a conversation in which that member wrote, even if they deleted the message since, or a connection request received (slice 3). An empty conversation is left out: "Report" would tell that someone opened it.
- **On the profile of someone they blocked**, the blocker reads it, with "Unblock". The blocked person only reads "You cannot write to Alice".
- **Blocked members** (built): a list on `/profile`, newest first, with "Unblock".
- Unblocking restores nothing. The two are strangers again, and the ordinary rules apply.
- All of it happens in the transaction of `blockUser`, which already cancels invitations and applications. Requests, answers and blocks between the same two people wait for each other, so a request sent at the same moment as a block does not survive it.
- A blocked member can still read public pages and answer public help requests, as today. See [Out of scope](#out-of-scope).

**Reporting a connection request** uses the same reasons and the same admin page as the chat. Only the recipient can report it, while they can still answer. The report keeps the note as it was. Resolving it with "delete" erases the note from the request, which stays.

---

## Data model

Postgres only. No outbox event, no atom, no claim.

**`member_connections`** (new): one row per pair, reused.

| Column | Notes |
| --- | --- |
| `id` | uuid |
| `pair_key` | Unique. Same value as `conversations.direct_key` (`directKeyFor`), so two crossed requests cannot create two rows |
| `requester_id`, `recipient_id` | FK `users`, cascade, different from each other. They swap when the other person asks |
| `status` | `pending`, `ignored`, `accepted`, `cancelled`, `removed` |
| `note` | Nullable, 200 characters at most. Erased when the request is accepted (it becomes a message), cancelled or blocked. The daily `media:gc` job also erases the notes of expired requests |
| `unanswered_count` | Requests in a row from this requester without an acceptance. Back to 0 on acceptance, to 1 when the roles swap |
| `requested_at` | Start of the 30 days and of the daily limit |
| `responded_at` | Acceptance, ignoring, cancellation or removal |
| `requester_seen_at` | When the requester saw the acceptance |
| `created_at`, `updated_at` | |

Indexes on `(recipient_id, status, requested_at)` and `(requester_id, status, requested_at)`.

**Changes to existing tables**

| Table | Change |
| --- | --- |
| `conversation_participants` | `request_state`: `accepted` (default, existing rows included), `pending`, `ignored`. `requested_at`, nullable: when the first message of the request arrived. Each person has their own state; the sender's is always `accepted` |
| `users` | `contact_policy` (built, migration `0051`): `everyone` (default), `shared_context`, `nobody`. `connections_visibility` (built, migration `0054`): `only_me` (default), `connections` |
| `chat_reports` | `source`: `message` (default) or `connection_request`. `conversation_id` becomes nullable, and required by a check when `source` is `message`. `snapshot_body` holds the note |

`help_requests.author_id` and `responses.author_id` are text columns that hold account ids (`0049_account_author_ids`): cast the uuid when comparing them.

---

## API

All routes need a session. `:id` is the other member.

**Message requests** (built)

| Route | Notes |
| --- | --- |
| `GET /conversations` | Items gain `requestState` (`accepted` or `pending`), `context?`, `sendBlocker?` (`blocked` or `request_pending`) and `nextMessageIsRequest?`, for the composer. Ignored ones only with `?requests=ignored` |
| `GET /conversations/:id/messages` | Gains the same fields, and `sendBlocker: contact_not_allowed` when the setting refuses a first message. `peerLastReadAt` is left out while the other person has not accepted |
| `POST /conversations` | **403** `contact_not_allowed` when the other member's setting refuses it. An existing conversation still opens |
| `POST /conversations/:id/messages` | While waiting: **403** `request_pending` for a second message, **400** `request_text_only` for an attachment, `request_too_long` over 500 characters. **403** `contact_not_allowed` if the setting changed before the first message. **429** `rate_limited` |
| `PATCH /conversations/:id/messages/:messageId`, and its reactions | **403** `request_pending` while waiting |
| `PATCH /conversations/:id/request` | `{ status: "accepted" \| "ignored" }`, recipient only. **409** `request_not_pending` |

**Connections** (built)

| Route | Notes |
| --- | --- |
| `GET /me/connections?state=accepted\|incoming\|outgoing&page=` | 24 per page, with `hasMore` and no total. Incoming items carry `context` and `note`; outgoing ones say `waiting` or `expired`, never `ignored` |
| `POST /me/connections/seen` | The requester has seen the acceptances |
| `GET /users/:id/connection` | For the profile: `{ state: "none" \| "outgoing" \| "incoming" \| "connected", canRequest, requestBlocker?, noteRequired, context?, at?, note?, ignored? }`. `ignored` is for the recipient. An ignored request still reads `outgoing` for its author |
| `POST /users/:id/connection` | `{ note? }`. **201** when sent, **200** when crossed requests connect. **400** `self_connection`, `note_required`; **403** `blocked`, `contact_not_allowed`; **409** `already_connected`, `already_requested`, `request_too_soon`; **422** `content_rejected`; **429** `rate_limited` |
| `PATCH /users/:id/connection` | `{ status: "accepted" \| "ignored" }`, recipient only. **409** `request_not_pending` |
| `DELETE /users/:id/connection` | Cancels one's own request or removes the connection. **204**, or **404** `connection_not_found` |
| `POST /users/:id/connection/reports` | `{ reason, details?, block? }`, recipient only. **409** `request_not_pending`, `already_reported` |
| `GET /users/:id/connections?page=` | Their crew, when the viewer is in it and it is shown. 24 per page, names only, with `hasMore` and no total. **403** `forbidden` otherwise |

**Settings, blocks and counts**

| Route | Notes |
| --- | --- |
| `PATCH /users/me` | Gains `contactPolicy`, `connectionsVisibility` (built) |
| `GET /me/blocks` | People the viewer blocked, newest first (built) |
| `GET /users/:id/contact` | For the profile: `{ blockedByMe, contactBlocker?, reportConversationId? }` (built) |
| `GET /me/badges` | Gains `messageRequests`, `connectionRequests`, `connectionAnswers` (built). `unreadMessages` stops counting pending and ignored conversations |

**Live updates**: `inbox.changed` also goes out when a connection request is sent, answered or taken back, without a `conversationId`, so that the count on "Crew" and an open `/crew` follow. The other person is not told about an ignored request or a removal. It also goes out when a message request arrives, is accepted or is ignored; for an ignored one, to the recipient only. The conversation socket gains `conversation.request_accepted` `{ type, conversationId }`, which gives the sender their composer back. Neither `conversation.read` nor `conversation.typing` leaves a recipient who has not accepted.

**Deploying the API before the web**: every field is additive. Until the Requests tab ships, the current web shows pending conversations in the inbox as it does today, so no message is lost in between. The project team page lists the owner's conversations as people to invite, and must then keep only the accepted ones.

---

## Pages

| Route | Content |
| --- | --- |
| `/messages` | "Inbox" and "Requests" tabs. A pending conversation opens with the context line and "Accept", "Ignore", "Block", "Report" above the composer |
| `/crew` | Requests received, then the crew (photo, name, headline, "Write to", "Remove"), then the requests sent with their state and "Cancel" |
| `/users/[id]` | "Add to my crew", "Waiting" with "Cancel", "Accept" and "Ignore", or "In your crew". Menu with "Remove from my crew", "Block", and "Report" when there is something to report. "Crew" card when the viewer may see it |
| `/requests/[id]` | "Add to my crew" next to each answer once resolved, for the author only |
| `/profile` | A "Privacy" panel with the settings, then the blocked members |

- "Crew" is a new entry in the "Community" group of the sidebar, next to "Messages". Its count adds the requests received and the acceptances not seen yet.
- The [member search](member-search.md) opens from a field under the title of `/crew`. Empty `/crew`: "Your crew starts with a good answer. Search for someone by name. Or help a member, ask a question, then add that person from their profile.", with links to the feed and to "New request".
- Everything exists in French and English. States are written out, never shown by colour alone.

---

## Delivery

One branch and one pull request per step, API before web.

| Slice | Content | Effort |
| --- | --- | --- |
| 1 — Message requests (**built**) | "Acted first" rule, request state, sender limits, Requests tab, counts, no push for requests, `notify_on_message` respected | M |
| 2 — Contact setting and blocking (**built**) | "Who can contact me first", block and report from the profile, list of blocked members | S |
| 3 — Connections (**built**) | `member_connections`, `/crew`, profile button, shared context, reports, effect of a block on connections | M |
| 4 — At the right moment (**built**) | "Add to my crew" on a resolved help request, "Who sees my crew" and its profile card | S |

Slice 1 is useful alone: it closes the open chat without waiting for connections. It needs the shared context for its request line, so that function is written there and reused in slice 3. The rows about connections in the "acted first" and blocking tables take effect with slice 3.

With slice 1, update [messaging-essentials.md](messaging-essentials.md) and the [API guide](../guides/web-api-integration.md). With slice 3, `/legal/privacy` lists connections, blocks and the notes of requests among the data collected.

---

## Tests

- **Rule**: one test per line of the "acted first" table, and one per action of the sender that must not open the inbox (answer, invitation, application).
- **No leak**: for the requester, the responses are identical whether the request is unopened, read, ignored or reported, in the REST fields and on the sockets.
- **Contact setting**: a stranger is refused by the last two values, before a conversation is created; people the member dealt with, and admins, are not; a request already received stays.
- **Limits**: second message refused, attachment refused, edit refused, delete then write again allowed, 11th message request and 21st connection request refused.
- **Existing conversations**: after the migration, every inbox has the same content and the same unread count.
- **Crossed requests** sent at the same time: one row, both connected.
- **Insisting**: a second request before 30 days is refused; a third in a row is refused; the other person can still ask.
- **Block**: connection, requests both ways, note and message request, in one transaction. Unblocking restores nothing.
- **Visibility**: a member who hides their crew does not appear in anyone else's, and nobody outside a crew can read it.
- **CV**: connecting changes neither +1 eligibility, nor votes, nor the public profile response, and writes no outbox event.
- **End to end**: a stranger writes, the recipient accepts, the sender writes again; then a request from a resolved question to `/crew`.

---

## Settled questions

Decided on 2026-12-29, with the alternative that was set aside.

1. **The name** (decision 11): "Crew" / « Équipage », rather than "Connections" / « Relations ». Project pages already say "team" (« équipe »), which is close in French: never use one word for the other in the texts.
2. **Answering a question does not open the inbox** (decision 5), rather than letting the author of a published answer write directly. It is the strictest choice, and it adds one click to an exchange the app wants to encourage. Look at how many requests are accepted a few weeks after slice 1, and loosen the rule if the filter mostly holds back useful messages.
3. **One message before a reply** (decision 6), rather than three. Three would be more comfortable for a real question, and noisier for the recipient.
4. **Requests between people with no shared history are allowed, with a note** (decision 2), rather than refused. Classmates who arrive together could not connect otherwise.

---

## Out of scope

- **Next lot**: member search, in [member-search.md](member-search.md) (by name: built).
- **Later lots**: notification centre and push for requests; suggestions and connections in common; invitation link or QR code; "ask my crew first" on a help request; learning pairs; inviting one's crew to a mission or a project; whole cohorts connected on arrival.
- One-way follow, for mentors or projects.
- Group conversations, as in [messaging-essentials.md](messaging-essentials.md).
- Automatic moderation of private messages. Only the note of a connection request is checked.
- Hiding a member's public questions, answers and projects from someone they blocked, or refusing that person's answers.
- Using connections to spot +1s given between friends. It is a real use for the data, but it needs its own rules and its own information for members.
- Any publication on Intuition.
