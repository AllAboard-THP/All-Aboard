# Help requests — finding them, the reply that helped, and notifications

**Status:** product decisions, 2026-12-30 to 2027-01-01. **Built:** [the filters of the feed](#finding-a-request-to-answer), [the requests for a member](#you-can-help-here), [the requests already asked](#already-asked), [the reply that helped](#the-reply-that-helped), and notifications (replies, and replies that helped).  
**Builds on:** the web push of the chat ([messaging-essentials.md](messaging-essentials.md), section 3.3) and of missions ([missions.md](missions.md#slice-6--push-notifications-built)). Same browsers, same keys, nothing new to configure.

The journey itself (publish, reply, resolve) is in [user-journeys.md](user-journeys.md). This page covers what the author says about the replies, and what tells people that something happened.

---

## Why

Someone who asks a question does not know that it was answered, unless they open the app and look. The sooner they come back, the sooner they say whether it helped, and the sooner the helper can get a +1.

---

## Finding a request to answer

The feed shows every request to everyone, newest first. A helper wants the ones that wait for them; someone with a problem wants the ones that were solved.

| Filter | Address | Keeps |
| --- | --- | --- |
| All | `/feed`, `/feed?type=requests` | Everything |
| Open | `/feed?state=open` | Requests that are not resolved |
| Unanswered | `/feed?state=unanswered` | Open, without any reply |
| Urgent | `/feed?state=urgent` | Open and marked urgent. A solved request is no longer urgent |
| Resolved | `/feed?state=resolved` | Solved, often with [the reply that helped](#the-reply-that-helped) |

- A second row under "All / Requests / Projects". A state belongs to requests, like a subject or a tag: choosing one leaves the projects out, and the row goes away for "Projects".
- It combines with the subject, the tag and the search. The order does not change.
- **The search reads the tags too**, as its field says ("Title, tag or content"). `%` and `_` are searched as they are written.
- The "Unanswered" panel beside the feed leads to the whole list, and goes away once that list is shown.

---

## You can help here

The filters still leave a helper to look for what they know. The app already has a good idea of it, so it suggests the open requests that match.

**What it starts from.** Nothing to declare, and no new setting:

- the skills with a **+1** that was not withdrawn;
- the skills of **their projects**, and the ones they worked with as a co-contributor;
- the skills they **follow for missions**;
- the **subjects of a mentor**.

**What matches.** A request carries free tags and a subject, not skills of the catalogue:

- a tag that is the skill ("react", "Ruby on Rails"), or that holds one of its words ("rails", "sql-injection" for SQL);
- a subject whose name shares a word with the skill ("Rails" for Ruby on Rails, "Git & GitHub" for Git), or a subject the mentor chose. A tag that names that subject counts too.

**What is left out:** one's own requests, those already answered by the member, resolved, hidden or deleted ones, those older than 90 days, and those of someone blocked, either way.

**The order:** requests without a reply first, then urgent ones, then the newest.

- **"For you"** in the filters of the feed (`/feed?state=for_you`), for a member who is signed in: the whole list, with what it is based on. A subject, a tag or a search leaves it.
- **"You can help here"** beside the feed: three at most, without what the first screen of the list already shows. No panel when nothing matches.
- Each one says why: "Among your skills: React".
- When nothing is known about someone, the page says where skills come from, and leads to missions and projects.
- **In the request form**, the skills of the catalogue are one click away from the tags. They lead the request to the people who have them. Free tags stay possible.
- It is private: nobody sees what is suggested to someone else. It is not a score, and no one is told that a request was suggested to them.

---

## Already asked

A solved request only helps the people who find it. Someone with a problem goes straight to the form, and waits for an answer that is already there.

**While the title is being typed**, the form shows under it the requests that look like it: three at most, as soon as the typing pauses.

- **Solutions first**: those with [a reply that helped](#the-reply-that-helped), then the other solved ones, then the closest.
- Each one gives its state and, when a reply helped, its first lines and who wrote it. That is often enough to know whether to open it.
- It opens in a **new tab**: what is already written in the form stays.
- **It informs, and never stands in the way.** No question, no box to tick, nothing to close. Two problems that look alike may not have the same answer, and a beginner should not have to prove that theirs is new. Nothing waits for the list, and it shows nothing when it fails.
- Only the exact same title is still refused, as before, with a link to the request that has it.
- It works before signing in, as the requests are public. The app does not store what is typed.

**What "look like it" means.** The title is compared with the words of the other requests, without accents and whatever their ending ("requêtes" finds "requête"):

- a word counts in full in a title, a little less as a tag, and less again in the description. Words that any question can hold do not count ("problème", "marche pas", "comment");
- a request shows when it shares at least two words, for nearly half of the title. One is not enough: "react" alone would bring up half of the site;
- **one of these words names a subject**: a skill, a school subject, a tag that any request carries, or a word that the request has in its title and again in its description. "WordPress shows a blank page" and "React shows a blank page" share a sentence, not a problem.

Measured on the demo requests, 2027-01-01:

| What was typed | Result |
| --- | --- |
| 25 titles written another way | 25 find theirs, first |
| The same, when that request has no tag | 21 find theirs |
| 23 titles about something else | None finds anything |
| 47 sentences typed again about another subject | 4 bring up a request that has nothing to do with it |

It compares words and not meanings: "my page is slow" does not find "performance problem". A tag helps a request to be found here too. Hidden and deleted requests never show, and neither does a reply held by moderation.

It is in the form for a new request only, not when editing one.

---

## The reply that helped

"Mark as resolved" does not say what solved the problem. The helper hears nothing, and someone with the same problem has to read the whole discussion.

- **The author of the request says "This reply helped me"** under a reply. Nobody else can, admins included: only they know. Not under their own replies.
- **One reply per request.** Readers find the solution at a glance, and the mark keeps its meaning. When two people helped, the author can still give a +1 to each one.
- **It resolves the request.** "Mark as resolved" stays, for a problem solved another way.
- The reply goes first, marked "Helped Bob". The others keep their order. The certification filter of mentors never hides it, nor what the mentor wrote.
- **The author can change their mind**: choose another reply, take the mark off (the request stays resolved), or reopen the request, which also takes the mark off.
- A reply that is deleted loses the mark with it. One that moderation hides keeps it, but nobody sees it until the reply can be read again.
- **The +1 is offered on the spot**, under the reply, and never given by itself. It names a skill, can be published on Intuition, and stays there once it is ("[certifications.md](certifications.md)"). Until now the author had to go to the profile of the helper.
- **The automatic summary** quotes this reply as the solution. Without one, it quotes the last reply and does not call it a solution. It is written again when the author changes their mind, or when a reply it may quote is deleted.
- **Reopening a request** is a new action for its author, next to "Resolved". It is also the way back from a click by mistake.
- Nothing about it goes on-chain, and it is not a score: no count on the profile, no ranking.

---

## A reply to your request, and a reply that helped

| Event | To | Title | Text | Opens |
| --- | --- | --- | --- | --- |
| A reply becomes visible | Author of the request | The title of the request | "Alice replied to your request" | The request |
| The author says that a reply helped | Who wrote the reply | The title of the request | "Your reply helped Bob" | The request |

- **Never the text of the reply**, nor its code: lock screens show notifications.
- **A reply becomes visible** when it is posted, or later if moderation held it back: when an admin approves it, or when its author edits what was held. The author of the request is never told about a reply they cannot read.
- **Nobody can reply to a request that is deleted or held by moderation**, its author and the admins included. It opens to replies again once moderation lets it go.
- Nothing for their own replies, nor for a request that is deleted or under moderation.
- Nothing when either one blocked the other.
- **At most one push every 15 minutes per person who replies, on the same request.** Two people who answer one after the other are both announced: each one may have the solution. Someone who sends three replies in a row is announced once.
- **A reply that helped is announced once**, in the same 15 minutes, whatever the author does with the mark. Taking it off says nothing.
- A resolved request still tells its author: a better answer can come later.
- A push that fails never makes the reply fail.

### Turning them on and off

- **On the request**, its author sees "Notify me of replies" while the request is open. This is the moment they need it. The button turns on the notifications of this browser, like the bell of the messages.
- **On the profile**, under "Browser notifications", the option "Help requests: replies, and replies that helped", on at first.
- The browser's permission covers the whole site: a browser that already gets messages or missions gets these too.
- The option uses `users.notify_on_comment`. It was a box for e-mails that were never sent, and nothing read it. Members who had turned it off keep it off: they said that they did not want to be told about replies, and nobody loses a notification they have today. Their request says so, with a link to the profile.

### Order of deployment

Browsers keep their version of `public/sw.js` for a while. The version before this page shows an unknown push as "New message" and opens the inbox. So the service worker goes first, in its own pull request, and the API sends the notification once that is deployed. An event added later reads "There is news about this request" and opens the request. That is why "Your reply helped Bob" did not need a pull request of its own.

---

## A request that is deleted or held by moderation

Members no longer read it, neither its text nor its title, whatever the way in: its page, the feed, the bookmarks, a like, or a conversation started from it. The author of a request may delete it because of what it holds, a password for example.

- It takes no like and no bookmark. Those it already had are kept, for the day moderation lets it go.
- The API still gives it to its author and to the admins. The site shows its page to nobody; admins read what is held in the moderation queue.
- A conversation started before keeps the title it was given: both people could read it then.

---

## Not in this lot

- A notification when a new request matches someone's skills. To decide once the suggestions have been used: a push nobody asked for teaches people to turn them off.
- A setting to add or hide a skill in the suggestions.
- Telling the other people of the discussion, for example the helper when the author answers them.
- Several replies that helped on one request.
- A comment on a line of the code. Decided in [line-comments.md](line-comments.md), not built.
- E-mails. The app cannot send any.
