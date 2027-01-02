/*
 * All-Aboard service worker — web push for the chat (#241 lot 3), for missions
 * (missions.md, slices 5 to 11) and for help requests (help-requests.md). The
 * push carries who and what, never the text of a message, a reply or a comment.
 * Browsers keep the version they have for a while: an event must be known here,
 * and deployed, before the API sends it.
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
      cancelled: () => "La mission a été annulée",
      closed: () => "La mission est terminée",
      left: (name) => `${name || "Quelqu’un"} a quitté la mission`,
      published: (_name, skills) => (skills ? `Nouvelle mission\u00a0: ${skills}` : "Nouvelle mission"),
      invited: (name) => `${name || "Quelqu’un"} vous invite à cette mission`,
      joined: (name) => `${name || "Quelqu’un"} a accepté votre invitation`,
    },
    missionNews: "Il y a du nouveau sur cette mission",
    helpRequest: {
      reply: (name) => `${name || "Quelqu’un"} a répondu à votre demande`,
      helpful: (name) => (name ? `Votre réponse a aidé ${name}` : "Votre réponse a aidé"),
    },
    helpRequestNews: "Il y a du nouveau sur cette demande",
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
      cancelled: () => "The mission was cancelled",
      closed: () => "The mission is over",
      left: (name) => `${name || "Someone"} left the mission`,
      published: (_name, skills) => (skills ? `New mission: ${skills}` : "New mission"),
      invited: (name) => `${name || "Someone"} invites you to this mission`,
      joined: (name) => `${name || "Someone"} accepted your invitation`,
    },
    missionNews: "There is news about this mission",
    helpRequest: {
      reply: (name) => `${name || "Someone"} replied to your request`,
      helpful: (name) => (name ? `Your reply helped ${name}` : "Your reply helped"),
    },
    helpRequestNews: "There is news about this request",
  },
};

function lang() {
  const language = (self.navigator && self.navigator.language) || "fr";
  return language.toLowerCase().startsWith("en") ? "en" : "fr";
}

/**
 * A push about a mission: its title, then what happened. Null when it is not one.
 * An event added after this version still opens the mission, with a neutral text.
 */
function buildMissionNotification(data, texts, prefix) {
  const valid =
    data &&
    data.type === "mission" &&
    typeof data.missionId === "string" &&
    typeof data.missionTitle === "string" &&
    typeof data.url === "string" &&
    /^\/(?:dashboard\/)?missions(?:\/|$)/.test(data.url);
  if (!valid) return null;
  const known = Object.prototype.hasOwnProperty.call(texts.mission, data.event);
  const name = typeof data.actorName === "string" ? data.actorName : "";
  const skills = Array.isArray(data.skills)
    ? data.skills.filter((skill) => typeof skill === "string" && skill).join(", ")
    : "";
  return {
    title: data.missionTitle || "All-Aboard",
    options: {
      body: known ? texts.mission[data.event](name, skills) : texts.missionNews,
      icon: "/icon.svg",
      badge: "/icon.svg",
      // One notification per mission and event: a new one replaces the previous.
      tag: `mission-${data.missionId}-${known ? data.event : "news"}`,
      renotify: true,
      data: { url: `${prefix}${data.url}` },
    },
  };
}

/**
 * A push about a help request: its title, then what happened. Null when it is
 * not one. An event added after this version still opens the request.
 */
function buildHelpRequestNotification(data, texts, prefix) {
  const valid =
    data &&
    data.type === "help_request" &&
    typeof data.helpRequestId === "string" &&
    typeof data.requestTitle === "string" &&
    typeof data.url === "string" &&
    /^\/requests\/[^/]/.test(data.url);
  if (!valid) return null;
  const known = Object.prototype.hasOwnProperty.call(texts.helpRequest, data.event);
  const name = typeof data.actorName === "string" ? data.actorName : "";
  return {
    title: data.requestTitle || "All-Aboard",
    options: {
      body: known ? texts.helpRequest[data.event](name) : texts.helpRequestNews,
      icon: "/icon.svg",
      badge: "/icon.svg",
      // One notification per request and event: a new reply replaces the previous.
      tag: `help-request-${data.helpRequestId}-${known ? data.event : "news"}`,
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
  const about =
    buildMissionNotification(data, texts, prefix) || buildHelpRequestNotification(data, texts, prefix);
  if (about) return about;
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
