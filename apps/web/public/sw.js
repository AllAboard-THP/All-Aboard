/*
 * All-Aboard service worker — chat web push only (#241 lot 3).
 * The push carries who and what (message, annotation, reply), never the text.
 * No caching, no offline mode.
 */

const TEXTS = {
  fr: {
    message: "vous a envoyé un message",
    annotation: "a annoté votre vidéo",
    reply: "a répondu à une annotation",
    fallback: "Nouveau message",
  },
  en: {
    message: "sent you a message",
    annotation: "annotated your video",
    reply: "replied to an annotation",
    fallback: "New message",
  },
};

function lang() {
  const language = (self.navigator && self.navigator.language) || "fr";
  return language.toLowerCase().startsWith("en") ? "en" : "fr";
}

/** Title and options for a push payload; exported for tests through `self`. */
function buildNotification(data) {
  const locale = lang();
  const texts = TEXTS[locale];
  const valid =
    data &&
    data.type === "chat" &&
    typeof data.conversationId === "string" &&
    typeof data.url === "string" &&
    data.url.startsWith("/messages/");
  if (!valid) {
    return { title: "All-Aboard", options: { body: texts.fallback, icon: "/icon.svg", data: { url: "/messages" } } };
  }
  const prefix = locale === "en" ? "/en" : "";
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
