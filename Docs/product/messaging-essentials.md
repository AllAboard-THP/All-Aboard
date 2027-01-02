# Chat essentials: reliability, safety and everyday features

**Status:** product decisions, 2026-12-18. **Built:** lot 1 — video durations (#243), message deletion and media cleanup (#244), reports and blocks (#246), and their web UI. Lot 2 built (API #249 and web). Lot 3 built: images and PDF, search, web push. All lots done. Issue: [#241](https://github.com/AllAboard-THP/All-Aboard/issues/241).  
**Builds on:** text chat and WebSocket ([phase 5](../tasks/api-rails-parity-phase5/README.md), [5b](../tasks/api-rails-parity-phase5b/README.md)), async media messages ([ADR 0008](../adr/0008-message-media-object-storage.md), [message-media-storage.md](../deployment/message-media-storage.md)), [video annotations](video-annotations.md).

This page is the product source of truth for the gaps and debts in the chat after the media and annotation work:

- **Reliability and safety (lot 1):** correct video durations, media retention, message deletion, reporting and blocking.
- **Everyday features (lot 2):** edit, reply to a message, reactions, "seen" and "typing".
- **Reach (lot 3):** images and PDF, search across conversations, web push notifications.

---

## Where the chat stands (2026-12-18)

- Conversations are **1:1 only** (`conversations.direct_key`).
- A message is `text`, `audio` or `video` (`message_kind`). It can be neither edited nor deleted.
- Media live in Cloudflare R2 on dev and staging (EU buckets). **A media object is never deleted**, even when its message, conversation or user goes (`delete` is only called when an upload fails).
- `conversation_participants.last_read_at` exists and feeds the unread count, but the other person never sees it.
- The conversation WebSocket is push-only: the server ignores what the client sends.
- The recorder sets `attachment_duration_ms` from the wall clock (`Date.now()` at start and stop). MediaRecorder WebM files carry no duration and no seek index, so the player relies on that value. One local run stored 1664 ms for a ~4 s video (#201), not explained.
- Anyone can write to anyone. Since [connections.md](connections.md) slice 1, a stranger's first message waits as a request.
- Chat content is not moderated. Admins have a moderation page for help requests and responses (`/admin/moderation`), not for the chat. No email provider, no service worker, no web manifest.

---

## Decisions (2026-12-18)

| # | Question | Decision |
| --- | --- | --- |
| 1 | Order | **Reliability first.** Lot 1 reliability and safety, lot 2 everyday features, lot 3 reach |
| 2 | Deleting a message | **"Message deleted" placeholder** at its place, for both people. Text erased, media object removed from R2 at once, annotations deleted with it |
| 3 | Media retention | **Deleted with the message**, plus a **cleanup job** for orphan objects. No time-based expiry |
| 4 | Reports | **Admin page of reports.** A user reports a message or a person; admins see and close reports. The reporter can also block |
| 5 | Reactions | **Fixed set of 6:** 👍 ❤️ 😂 😮 🙏 ✅ |
| 6 | Other attachments | **Images and PDF**, 10 MB, image preview in the thread |
| 7 | Notifications outside the app | **Web push** (service worker + VAPID). No email |
| 8 | Search | **Across all my conversations**, message and annotation text, jump to the hit. Postgres full text, French |

Defaults taken with these decisions (change them here if needed):

| Topic | Default |
| --- | --- |
| Who deletes | Only the author, any time. Admins can delete a reported message |
| Edit | Text messages only, author only, no time limit, "edited" mark. Media messages cannot be edited |
| Reply to a deleted message | The quote shows "Message deleted" |
| Reactions per person | A person can add several of the 6, one of each, and remove them |
| Block | Either person can block the other. The conversation stays readable for both, nobody can send in it while the block holds. The blocked person sees "You cannot reply to this conversation", not who blocked whom. Only the blocker can unblock |
| What an admin sees of a report | The reported message as it was when reported (text snapshot, media link), the reason and the details. Not the rest of the conversation |
| Reported media | Kept as evidence while the report is open, even if the author deletes the message. Released when the report is resolved or dismissed |
| Reporting twice | One open report per reporter and message (`already_reported`) |
| "Seen" | Shown under the last own message the other person has read, from their `last_read_at` |
| "Typing" | Sent over the socket, never stored, shown for 5 s after the last keystroke |
| Push content | Sender name and "sent you a message", no message text (lock screens) |
| Push frequency | At most one push per conversation every 2 minutes, and none while the recipient has that conversation open |
| Image metadata | JPEG, PNG and WebP are re-encoded in the browser before upload to drop metadata (GPS position). GIF is sent as is |

---

## Lot 1: reliability and safety

### 1.1 Correct video durations (web)

- Measure the recorded time from MediaRecorder's own `start` and `stop` events, not from the moment the user clicked, and sum the pauses out if pause is ever added.
- Write the duration into the WebM header before upload (EBML `Duration`, e.g. with `fix-webm-duration`), so the browser knows the length and can seek. The player keeps `attachment_duration_ms` as a fallback.
- Find the cause of the 1664 ms case first (likely the start timestamp taken before the share picker closed, or a late first chunk) and cover it with a test.
- The API keeps capping the duration by source. No server-side transcoding.

### 1.2 Delete a message (API + web)

`DELETE /conversations/:id/messages/:messageId`, author only (admins through the report flow).

- Sets `deleted_at`, clears `body` and the `attachment_*` columns, deletes the message's annotations (cascade), its reactions and the R2 object. If the R2 delete fails, the message is still deleted and the cleanup job removes the object later.
- `ChatMessage` gains `deletedAt`. A deleted message keeps its place, author and time, and shows "Message deleted".
- WebSocket event `message.deleted` `{ type, conversationId, messageId }`.
- The inbox preview shows "Message deleted" when it was the last message.

### 1.3 Media cleanup job (API)

A script `pnpm --filter @allaboard/api media:gc`:

- lists the objects under `messages/` and deletes those no message references, older than 24 h (so uploads in flight are kept);
- `--dry-run` prints what it would delete;
- also clears the leftovers of deleted users and conversations, whose message rows go by cascade.

Run daily by a Dokploy schedule on each environment's API. The storage doc gets a "Retention" section.

### 1.4 Report and block (API + web)

**`chat_reports`**

| Column | Notes |
| --- | --- |
| `id` | uuid |
| `reporter_id` | FK `users` |
| `reported_user_id` | FK `users` |
| `conversation_id` | FK `conversations` |
| `message_id` | Nullable FK `messages` (set null). Null when a person is reported without a message |
| `snapshot_kind`, `snapshot_body`, `snapshot_attachment_key`, `snapshot_attachment_mime`, `snapshot_created_at` | The message as it was when reported |
| `reason` | `spam`, `harassment`, `inappropriate`, `other` |
| `details` | Optional, up to 1000 characters |
| `status` | `open`, `resolved`, `dismissed` |
| `handled_by`, `handled_at`, `created_at` | |

**`user_blocks`**: primary key `(blocker_id, blocked_id)`, `created_at`.

| Route | Purpose |
| --- | --- |
| `POST /conversations/:id/reports` | `{ messageId?, reason, details?, block? }` |
| `POST /users/:id/block`, `DELETE /users/:id/block` | Block, unblock |
| `GET /admin/chat-reports?status=` | Admin list |
| `PATCH /admin/chat-reports/:id` | `{ status, deleteMessage? }` |

- Sending a message, a media message or an annotation in a conversation with a block in either direction returns 403 `blocked`. Opening a new conversation with that person too.
- `GET /conversations` and the thread tell the viewer `blockedByMe` / `canSend`.
- Web: "Report" and "Block" in a message's menu and in the conversation header. A "Chat reports" tab in the admin moderation page. Both actions are also on the member's profile, and `/profile` lists the blocked members ([connections.md](connections.md#blocking)).

---

## Lot 2: everyday features

### 2.1 Edit (API + web)

`PATCH /conversations/:id/messages/:messageId` `{ body }`, text messages, author only. Sets `edited_at`. WebSocket `message.updated` `{ conversationId, item }` (the `ChatMessage` without `reactions`). "Edited" mark in the bubble.

### 2.2 Reply to a message

`messages.reply_to_message_id` (nullable FK, set null). `POST` messages accepts `replyToMessageId` in the same conversation. `ChatMessage.replyTo` carries an excerpt: author, kind, first 140 characters, `deleted`. Clicking the quote scrolls to the original, loading older pages if needed (`around=<messageId>`, see 3.2).

### 2.3 Reactions

**`message_reactions`**: `(message_id, user_id, emoji)` unique, `emoji` in the fixed set, cascade with the message.

`PUT` and `DELETE /conversations/:id/messages/:messageId/reactions/:emoji`. `ChatMessage.reactions`: `[{ emoji, count, mine }]`. WebSocket `message.reactions` `{ type, conversationId, messageId, userId, emoji, added, counts }` (counts only; each client keeps its own `mine` and flips it when `userId` is itself).

### 2.4 "Seen" and "typing"

- `PATCH /conversations/:id/read` broadcasts `conversation.read` `{ type, userId, lastReadAt }`. The web shows "Seen" under the viewer's last message with `created_at ≤ lastReadAt`.
- The socket starts reading client frames: `{ type: "typing" }`, at most one every 3 s per client, relayed to the other participant as `conversation.typing` `{ type, userId }`. Unknown frames are ignored. Nothing is stored.

---

## Lot 3: reach

### 3.1 Images and PDF

- `message_kind` gains `image` and `file`. `attachment_source` gains `upload`.
- Accepted: `image/png`, `image/jpeg`, `image/webp`, `image/gif`, `application/pdf`, 10 MB. The API checks the file's first bytes against the declared type, not only the header.
- Same upload route and storage as media messages, same deletion and cleanup. An optional caption in `body`.
- Images show as a thumbnail that opens full size. PDFs show name and size, and open in a new tab. The signed URL for a PDF sets `Content-Disposition: attachment`.
- Paste and drag-and-drop in the composer.

### 3.2 Search

- Generated `tsvector` columns (config `french`, accents folded with `translate()` because `unaccent` is not immutable and needs an extension) on `messages.body` and on annotation and reply bodies, GIN indexes.
- `GET /conversations/search?q=&page=`: hits in the viewer's conversations, newest first, with conversation, other participant, message id, date and a highlighted excerpt (`ts_headline`). Deleted messages are excluded.
- `GET /conversations/:id/messages?around=<messageId>` returns the page that contains that message, so the thread can open on it.
- Web: a search field above the inbox; results replace the list; a hit opens the thread on the message and highlights it.

### 3.3 Web push

- `push_subscriptions`: `user_id`, `endpoint` (unique), `p256dh`, `auth`, `user_agent`, `created_at`, `last_used_at`. Deleted when the push service answers 404 or 410.
- `POST /me/push-subscriptions`, `DELETE /me/push-subscriptions` (by endpoint). `GET /push/vapid-public-key`.
- The API sends with the `web-push` package. Keys in `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, stored in Vaultwarden, one pair per environment. Without keys, push is off and the API says so at startup, like the certification publisher.
- Sent on a new message (any kind) and on a new annotation or reply, under the frequency rule above. Clicking the notification opens the conversation.
- Web: a service worker (`/sw.js`) and a web manifest (needed for push on iPhone, from the home screen only). A bell in the inbox header turns notifications on or off for this browser (built instead of the first-message prompt and the profile switch: one control, where the messages are).
- Endpoints are limited to the browsers' push services (FCM, Mozilla, Windows, Apple): the URL comes from the browser, so an open list would let anyone make the API post anywhere.

---

## API contract

New `ChatMessage` fields: `deletedAt`, `editedAt`, `replyTo`, `reactions`. New WebSocket `type` values: `message.deleted`, `message.updated`, `message.reactions`, `conversation.read`, `conversation.typing`. As with annotations, a client that ignores unknown types keeps working while the web and the API deploy separately. OpenAPI minor version bump per API PR.

---

## Delivery

One branch and PR per step, API before web within a lot.

| Lot | PR | Content |
| --- | --- | --- |
| 1 | Web | Correct video durations (1.1) |
| 1 | API | Delete a message, R2 removal, cleanup job, retention docs (1.2, 1.3) |
| 1 | API | Reports, blocks, admin routes (1.4) |
| 1 | Web | Delete, report and block in the thread, admin "Chat reports" tab |
| 2 | API | Edit, reply, reactions, read and typing events |
| 2 | Web | Same, in the thread and composer |
| 3 | API + web | Images and PDF |
| 3 | API + web | Search |
| 3 | API + web | Web push (needs VAPID keys on each environment) |

---

## Out of scope

- Group conversations.
- Email notifications.
- Sanctions beyond deleting a reported message (suspension, ban).
- Automatic moderation of chat content (denylist, AI).
- Time-based expiry of media.
- Edit history.
- End-to-end encryption.
