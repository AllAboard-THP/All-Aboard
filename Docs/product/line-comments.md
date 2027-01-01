# Comments on lines of code

**Status:** product decisions, 2027-01-01. **Nothing is built.** One thing to look at first: [the code that members really send](#to-check-before-slice-1).  
**Builds on:** the replies of a help request ([help-requests.md](help-requests.md)).

---

## Why

A helper often has one thing to say about one line: "here, `data` is a new array at each render". Today they write a reply below, and describe the place by hand: "in your `useEffect`, the third line". The author searches for it, and so does everyone who reads it later.

A comment on the line says where by itself. It is also easier to write: someone who has no full answer can still point at what looks wrong.

---

## The idea

**A comment on lines is a reply that knows which lines it is about.** It is not a second kind of message beside the replies.

| What a reply already has | So a comment has it too |
| --- | --- |
| Moderation, and the admin queue | Nothing new to moderate |
| The notification to the author of the request, once every 15 minutes per person | Five remarks in a row are announced once |
| "This reply helped me", and the +1 offered with it | One remark on the right line can be the solution |
| Its text, with code if needed, that its author can edit or delete | Same form, same rights |
| The count of replies, the "Unanswered" filter, the mentors' certification filter | A request with a comment is no longer unanswered |

The discussion stays one list, and the only place where everything can be read. The code shows the same comments where they belong.

---

## Decisions (2027-01-01)

| # | Question | Decision | What was set aside |
| --- | --- | --- | --- |
| 1 | Is a comment a reply? | **Yes**, a reply attached to lines | A separate object, as the [video annotations](video-annotations.md): its own threads, moderation, notifications and "helped" to build again |
| 2 | What happens to a comment when its lines change? | **It stays in the discussion, marked "On lines changed since". The old lines are not kept** | Keep the old lines with the comment. Clearer for later readers, but what an author removes, such as a password, stays public |
| 3 | Which code? | **The code of the request first**, the code of a reply in a later slice | Both at once: twice the screens to get right before anyone has used it |
| 4 | Who can comment? | **Whoever can reply**: any member who is signed in, the author included | Mentors only: fewer people to help |
| 5 | How many lines at once? | **1 to 20, in one block** | No limit: a comment on everything is a plain reply |

Decision 2 is the one that matters most. See [when the code changes](#when-the-code-changes).

---

## Journey

```text
 javascript                                   Copy
 1    useEffect(() => {
 2      fetch(url)
 3        .then(setData);
 4 ●1 }, [data]);
      ┌──────────────────────────────────────────┐
      │ Alice · Line 4                           │
      │ `data` changes at each fetch, so this    │
      │ runs again. Depend on `url` instead.     │
      │ Comment on this line · See in discussion │
      └──────────────────────────────────────────┘
 5    return <List items={data} />;
```

**Comment**

1. The code of a request shows its line numbers. Above it, one short line says that a number can be chosen to comment.
2. The helper chooses a number. A second one extends the choice: "Lines 2 to 4". The same one again cancels it.
3. The form of a reply opens under these lines: a text, "Add code", "Comment", "Cancel". The chosen lines can change without losing the text.
4. Once sent, the comment shows under its lines and in the discussion.

**Read**

1. A marker beside the last line says how many comments there are. All are closed at first, so that the code can be read. Above the code: "3 comments on this code".
2. A marker opens the comments under the line. "See in the discussion" leads to the reply, where the author finds "This reply helped me".
3. In the discussion, the reply shows "On lines 2 to 4" and these lines above its text. This leads back to the code.
4. To answer, choose "Comment on these lines", or write a plain reply. There is no thread inside a thread.

**Signed out:** numbers and comments can be read. Choosing a line leads to the sign-in page, then back to the request.

**Without a mouse**

- On a phone, two taps make a range. Nothing relies on dragging or on a pointer that hovers.
- With a keyboard, the numbers are one stop for the Tab key, not one per line. Arrows move, Enter chooses, Shift with an arrow extends, Escape closes the form and goes back to the number.
- A screen reader hears "Line 4, 1 comment", and that the comment was sent.
- Numbers and markers are never part of what is copied.

---

## When the code changes

The author of a request can edit its code. When they save, the API compares the old and the new code, line by line.

- **Lines that did not change keep their comments**, even if they moved up or down.
- **Lines that changed or went away lose theirs on the code.** The comment stays in the discussion, marked "On lines changed since". It can still be the reply that helped.

| The author | A comment on lines 4 to 5 |
| --- | --- |
| Adds three lines at the top | Moves to lines 7 to 8 |
| Changes line 9, or only the language | Does not move |
| Changes line 5, or removes it | "On lines changed since" |
| Adds a line between 4 and 5 | "On lines changed since": it is no longer one block |
| Indents the lines differently | "On lines changed since": in Python, this can be the whole problem |
| Changes spaces at the end of a line | Does not move: nobody can see it |
| Cuts these two lines and pastes them much further down | "On lines changed since" |
| Removes the code | "On lines changed since" |
| Puts the old code back | Stays "On lines changed since" |

**Why the old lines are not kept.** An author who removes something expects it to be gone. Help requests are public, and people do paste passwords and API keys by mistake. A comment that still quoted the line would keep the key on the page, where the author cannot remove it.

**The price.** Someone who corrects the code after a good comment leaves later readers without the mistake it was about. So the edit form says it, when the code has comments: "3 comments are on this code. If you change their lines, they stay in the discussion without them. To show a corrected version, add it in a reply." Keeping the old lines, if the author agrees, can come later.

---

## Rules

- **A comment cannot move to other lines.** Its author deletes it and writes another one.
- **Two people can comment on the same lines.** Both show under one marker when the last line is the same.
- **A resolved request** can still get comments, as it can get replies.
- **Held by moderation:** the comment shows neither on the code nor in the discussion, except to those who can already read such a reply. A marker never counts what the reader cannot see.
- **The certification filter of mentors** hides comments as it hides replies, on the code too.
- **The notification** is the one of a reply: "Alice replied to your request". It never quotes the text nor the code. The service worker does not change.
- **A code of one line** has no numbers: the whole code is the line.
- **Code written inside a text**, between triple backticks, has no numbers. The form has a field for code, and it is the one that gets comments.
- Not a score, and nothing goes on-chain.

---

## Data and API

Three columns on `responses`, all empty for a plain reply:

| Column | Notes |
| --- | --- |
| `line_start`, `line_end` | Integers from 1, both or none, 20 lines at most. They follow the code when it is edited |
| `lines_changed_at` | Set when the lines changed. The two numbers are then emptied |

The next free migration number is taken when it is built.

**`POST /help-requests/:id/responses`** accepts `lines: { start, end, code }`. `code` is what the helper saw on these lines.

| Answer | When |
| --- | --- |
| **400** `invalid_lines` | The request has no code, the lines do not exist, or there are more than 20 |
| **409** `code_changed` | `code` is not what these lines hold now: the author edited the code in the meantime. The page loads the new code and keeps what was typed |

**`GET /help-requests/:id`** gives each reply `lines: { start, end }`, or `lines: { changed: true }`. Nothing for a plain reply, so an older site shows a comment as a reply.

**`PATCH /help-requests/:id`** moves the comments in the transaction that saves the code. Posting a comment and editing the code both lock the request first, so a comment cannot land on a line that is moving. The edit form sends the code each time, changed or not: the same code moves nothing.

**The comparison** ignores line endings and spaces at the end of a line. It sets aside the identical start and end, then looks for the longest list of lines kept in order. A code can hold 50,000 characters, so the part to compare has a limit: above 2,000 lines, its comments are marked as changed.

**To fix on the way:** `POST /help-requests/:id/responses` only checks that the request exists. It accepts a reply on a request that is deleted or held by moderation. Comments need the right check, and so do replies.

---

## Slices

| # | Content | Done when |
| --- | --- | --- |
| 1 | **API**: columns, `lines` in and out, comments that follow the code, the check above | Each line of the [table of changes](#when-the-code-changes) has its test, and so does a comment sent while the code is edited |
| 2 | **Site**: line numbers, choosing lines, comments on the code and in the discussion, the sentence of the edit form | A helper comments on two lines and the author says that it helped, with a mouse, with a keyboard, and at 320 px |
| 3 | **Code of a reply**, once the first two have been used | Same journey, on the code of a reply |

The API goes first. An API without slice 1 ignores `lines` and would save the comment as a plain reply.

The code of the site (`PostCardCodeBlock`) also shows replies and written text. Slice 2 adds a block for numbered lines and leaves that one as it is.

---

## Not in this lot

- **Corrected lines that the author applies in one click**, as on GitHub. The code here is a question, not a file to merge.
- "Resolved" on each comment. The request has its own state, and one reply that helped.
- Colours for the syntax. Useful, and a separate piece of work.
- Comments that appear live. The discussion does not do it either.
- Telling a helper that the author answered them. It is missing for replies too ([help-requests.md](help-requests.md#not-in-this-lot)).
- Comments on code sent in the chat.

---

## To check before slice 1

Line numbers help with 30 lines of code, much less with 2. The demo requests do not settle it: 29 of them have code, half of them 2 lines or fewer, 7 at most. Nobody has looked at what real members send yet. If it is that short too, a comment on a line brings little, and this whole lot can wait.
