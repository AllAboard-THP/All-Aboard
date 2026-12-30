# Help requests — notifications

**Status:** product decisions, 2026-12-30. **Built:** the service worker, the push of the API, the button on the request and the option of the profile.  
**Builds on:** the web push of the chat ([messaging-essentials.md](messaging-essentials.md), section 3.3) and of missions ([missions.md](missions.md#slice-6--push-notifications-built)). Same browsers, same keys, nothing new to configure.

The journey itself (publish, reply, resolve) is in [user-journeys.md](user-journeys.md). This page only covers what tells people that something happened.

---

## Why

Someone who asks a question does not know that it was answered, unless they open the app and look. The sooner they come back, the sooner they say whether it helped, and the sooner the helper can get a +1.

---

## A reply to your request

| Event | To | Title | Text | Opens |
| --- | --- | --- | --- | --- |
| A reply becomes visible | Author of the request | The title of the request | "Alice replied to your request" | The request |

- **Never the text of the reply**, nor its code: lock screens show notifications.
- **A reply becomes visible** when it is posted, or later if moderation held it back: when an admin approves it, or when its author edits what was held. The author of the request is never told about a reply they cannot read.
- Nothing for their own replies, nor for a request that is deleted or under moderation.
- Nothing when either one blocked the other.
- **At most one push every 15 minutes per person who replies, on the same request.** Two people who answer one after the other are both announced: each one may have the solution. Someone who sends three replies in a row is announced once.
- A resolved request still tells its author: a better answer can come later.
- A push that fails never makes the reply fail.

### Turning them on and off

- **On the request**, its author sees "Notify me of replies" while the request is open. This is the moment they need it. The button turns on the notifications of this browser, like the bell of the messages.
- **On the profile**, under "Browser notifications", the option "Replies to my help requests", on at first.
- The browser's permission covers the whole site: a browser that already gets messages or missions gets these too.
- The option uses `users.notify_on_comment`. It was a box for e-mails that were never sent, and nothing read it. Members who had turned it off keep it off: they said that they did not want to be told about replies, and nobody loses a notification they have today. Their request says so, with a link to the profile.

### Order of deployment

Browsers keep their version of `public/sw.js` for a while. The version before this page shows an unknown push as "New message" and opens the inbox. So the service worker goes first, in its own pull request, and the API sends the notification once that is deployed. An event added later reads "There is news about this request" and opens the request.

---

## Not in this lot

- Telling the other people of the discussion, for example the helper when the author answers them.
- "This reply helped me", which will tell the person who helped.
- E-mails. The app cannot send any.
