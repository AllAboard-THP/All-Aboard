/*
 * All-Aboard service worker — web push for the chat (#241 lot 3) and for
 * missions (missions.md, slices 5 and 6). The push carries who and what, never
 * the text of a message or a comment.
 * No caching, no offline mode.
 */

const TEXTS = {
  fr: {
    message: "vous a envoyé un message",
    annotation: "a annoté votre vidéo",
    reply: "a répondu à une annotation",
    fallback: "Nouveau message",
    mission: {
      application: (name) => `${name || "Quelqu’un"} a candidaté`,
      // The same words for yes and no: a refusal does not show on a locked screen.
      answer: () => "Il y a une réponse à votre candidature",
      deliverable: (name) => `${name || "Quelqu’un"} a déposé un livrable`,
      validated: () => "Votre travail a été validé",
    },
  },
  en: {
    message: "sent you a message",
    annotation: "annotated your video",
    reply: "replied to an annotation",
    fallback: "New message",
    mission: {
      application: (name) => `${name || "Someone"} applied`,
      answer: () => "There is an answer to your application",
      deliverable: (name) => `${name || "Someone"} added a deliverable`,
      validated: () => "Your work was validated",
    },
  },
};

function lang() {
  const language = (self.navigator && self.navigator.language) || "fr";
  return language.toLowerCase().startsWith("en") ? "en" : "fr";
}

/** A push about a mission: its title, then what happened. Null when it is not one. */
function buildMissionNotification(data, texts, prefix) {
  const valid =
    data &&
    data.type === "mission" &&
    typeof data.missionId === "string" &&
    typeof data.missionTitle === "string" &&
    typeof data.url === "string" &&
    /^\/(?:dashboard\/)?missions(?:\/|$)/.test(data.url) &&
    Object.prototype.hasOwnProperty.call(texts.mission, data.event);
  if (!valid) return null;
  return {
    title: data.missionTitle || "All-Aboard",
    options: {
      body: texts.mission[data.event](typeof data.actorName === "string" ? data.actorName : ""),
      icon: "/icon.svg",
      badge: "/icon.svg",
      // One notification per mission and event: a new one replaces the previous.
      tag: `mission-${data.missionId}-${data.event}`,
      renotify: true,
      data: { url: `${prefix}${data.url}` },
    },
  };
}

/** Title and options for a push payload; exported for tests through `self`. */
function buildNotification(data) {
  const locale = lang();
  const texts = TEXTS[locale];
  const prefix = locale === "en" ? "/en" : "";
  const mission = buildMissionNotification(data, texts, prefix);
  if (mission) return mission;
  const valid =
    data &&
    data.type === "chat" &&
    typeof data.conversationId === "string" &&
    typeof data.url === "string" &&
    data.url.startsWith("/messages/");
  if (!valid) {
    return { title: "All-Aboard", options: { body: texts.fallback, icon: "/icon.svg", data: { url: "/messages" } } };
  }
  return {
    title: typeof data.senderName === "string" && data.senderName ? data.senderName : "All-Aboard",
    options: {
      body: texts[data.activity] || texts.message,
      icon: "/icon.svg",
      badge: "/icon.svg",
      // One notification per conversation: a new one replaces the previous.
      tag: `chat-${data.conversationId}`,
      renotify: true,
      data: { url: `${prefix}${data.url}` },
    },
  };
}
self.buildNotification = buildNotification;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = null;
  try {
    data = event.data ? event.data.json() : null;
  } catch {
    data = null;
  }
  const { title, options } = buildNotification(data);
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/messages", self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (new URL(client.url).origin === target.origin && "focus" in client) {
          return client.focus().then((focused) => (focused && "navigate" in focused ? focused.navigate(target.href) : focused));
        }
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
