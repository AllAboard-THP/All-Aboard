import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cookies } from "next/headers";

import type {
  HelpRequestPushEvent,
  HelpRequestPushPayload,
  MissionPushEvent,
  MissionPushPayload,
} from "@allaboard/types";
import { GET as configGet } from "@/app/api/push/config/route";
import { DELETE as unsubscribe, POST as subscribe } from "@/app/api/me/push-subscriptions/route";
import manifest from "@/app/manifest";
import { detectPushSupport, urlBase64ToUint8Array } from "@/lib/push-client";

vi.mock("@/lib/api-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-server")>();
  return { ...actual, getApiBaseUrl: () => "http://api.test:4000" };
});
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

/** Loads public/sw.js in a sandbox and returns its notification builder. */
function loadServiceWorker(language: string) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const self: Record<string, unknown> = {
    navigator: { language },
    location: { origin: "https://allaboard.fr" },
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      listeners[type] = fn;
    },
    skipWaiting: () => undefined,
    clients: { claim: () => Promise.resolve() },
  };
  const code = fs.readFileSync(path.join(__dirname, "../public/sw.js"), "utf8");
  vm.runInNewContext(code, { self, URL });
  return {
    build: self.buildNotification as (data: unknown) => { title: string; options: Record<string, unknown> },
    listeners,
  };
}

describe("web push on the web (#241 lot 3)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("builds notifications without message text, in French or English", () => {
    const payload = {
      type: "chat",
      conversationId: "c1",
      senderName: "Alice",
      activity: "annotation",
      messageKind: "video",
      url: "/messages/c1",
    };
    const fr = loadServiceWorker("fr-FR").build(payload);
    expect(fr.title).toBe("Alice");
    expect(fr.options).toMatchObject({ body: "a annoté votre vidéo", tag: "chat-c1", data: { url: "/messages/c1" } });
    const en = loadServiceWorker("en-US").build({ ...payload, activity: "message" });
    expect(en.options).toMatchObject({ body: "sent you a message", data: { url: "/en/messages/c1" } });
    // Anything else falls back to the inbox, never to a foreign URL.
    const odd = loadServiceWorker("fr").build({ ...payload, url: "https://evil.example" });
    expect(odd.options).toMatchObject({ data: { url: "/messages" } });
    expect(loadServiceWorker("fr").listeners).toHaveProperty("push");
    expect(loadServiceWorker("fr").listeners).toHaveProperty("notificationclick");
  });

  it("shows a push about a mission, and opens the board", () => {
    const payload: MissionPushPayload = {
      type: "mission",
      missionId: "m1",
      missionTitle: "Booking form",
      event: "application",
      actorName: "Alice",
      url: "/dashboard/missions",
    };
    const fr = loadServiceWorker("fr-FR").build(payload);
    expect(fr.title).toBe("Booking form");
    expect(fr.options).toMatchObject({
      body: "Alice a candidaté",
      tag: "mission-m1-application",
      data: { url: "/dashboard/missions" },
    });
    const en = loadServiceWorker("en-GB");
    const said = (event: MissionPushPayload["event"]) => en.build({ ...payload, event }).options;
    expect(said("answer")).toMatchObject({
      body: "There is an answer to your application",
      data: { url: "/en/dashboard/missions" },
    });
    expect(said("deliverable").body).toBe("Alice added a deliverable");
    expect(said("validated").body).toBe("Your work was validated");
    // An address outside missions: the usual fallback.
    for (const url of ["/missionsevil", "https://evil.example"]) {
      expect(en.build({ ...payload, url }).options).toMatchObject({ data: { url: "/messages" } });
    }
  });

  it("has a text for every mission event, before the API sends it", () => {
    // Typed by event: a new one does not compile until its texts are written here.
    const texts: Record<MissionPushEvent, [fr: string, en: string]> = {
      application: ["Alice a candidaté", "Alice applied"],
      answer: ["Il y a une réponse à votre candidature", "There is an answer to your application"],
      deliverable: ["Alice a déposé un livrable", "Alice added a deliverable"],
      validated: ["Votre travail a été validé", "Your work was validated"],
      cancelled: ["La mission a été annulée", "The mission was cancelled"],
      closed: ["La mission est terminée", "The mission is over"],
      left: ["Alice a quitté la mission", "Alice left the mission"],
      published: ["Nouvelle mission\u00a0: React, Docker", "New mission: React, Docker"],
      invited: ["Alice vous invite à cette mission", "Alice invites you to this mission"],
      joined: ["Alice a accepté votre invitation", "Alice accepted your invitation"],
    };
    const fr = loadServiceWorker("fr-FR");
    const en = loadServiceWorker("en-US");
    for (const event of Object.keys(texts) as MissionPushEvent[]) {
      const payload: MissionPushPayload = {
        type: "mission",
        missionId: "m1",
        missionTitle: "Booking form",
        event,
        actorName: "Alice",
        skills: ["React", "Docker"],
        url: "/missions/m1",
      };
      expect(fr.build(payload)).toMatchObject({
        title: "Booking form",
        options: { body: texts[event][0], tag: `mission-m1-${event}`, data: { url: "/missions/m1" } },
      });
      expect(en.build(payload).options).toMatchObject({
        body: texts[event][1],
        data: { url: "/en/missions/m1" },
      });
    }
  });

  it("opens the mission for an event it does not know, and survives missing details", () => {
    const payload = { type: "mission", missionId: "m1", missionTitle: "Booking form", url: "/missions/m1" };
    const fr = loadServiceWorker("fr");
    const en = loadServiceWorker("en");
    for (const event of ["added_later", "toString", undefined, 3]) {
      expect(en.build({ ...payload, event })).toMatchObject({
        title: "Booking form",
        options: {
          body: "There is news about this mission",
          tag: "mission-m1-news",
          data: { url: "/en/missions/m1" },
        },
      });
    }
    expect(fr.build({ ...payload, event: "added_later" }).options.body).toBe("Il y a du nouveau sur cette mission");
    // No name, no skills, or something else in their place.
    expect(fr.build({ ...payload, event: "invited" }).options.body).toBe("Quelqu’un vous invite à cette mission");
    expect(en.build({ ...payload, event: "left", actorName: 3 }).options.body).toBe("Someone left the mission");
    for (const skills of [undefined, [], "React", [3, "", null]]) {
      expect(en.build({ ...payload, event: "published", skills }).options.body).toBe("New mission");
    }
  });

  it("shows a reply to a help request, and opens the request", () => {
    // Typed by event: a new one does not compile until its texts are written here.
    const texts: Record<HelpRequestPushEvent, [fr: string, en: string]> = {
      reply: ["Alice a répondu à votre demande", "Alice replied to your request"],
      helpful: ["Votre réponse a aidé Alice", "Your reply helped Alice"],
    };
    const fr = loadServiceWorker("fr-FR");
    const en = loadServiceWorker("en-US");
    const payload: HelpRequestPushPayload = {
      type: "help_request",
      helpRequestId: "r1",
      requestTitle: "useEffect en boucle",
      event: "reply",
      actorName: "Alice",
      url: "/requests/r1",
    };
    for (const event of Object.keys(texts) as HelpRequestPushEvent[]) {
      expect(fr.build({ ...payload, event })).toMatchObject({
        title: "useEffect en boucle",
        options: { body: texts[event][0], tag: `help-request-r1-${event}`, data: { url: "/requests/r1" } },
      });
      expect(en.build({ ...payload, event }).options).toMatchObject({
        body: texts[event][1],
        data: { url: "/en/requests/r1" },
      });
    }
    // An event added later, or no name: the request still opens, with a neutral text.
    expect(fr.build({ ...payload, event: "added_later" }).options).toMatchObject({
      body: "Il y a du nouveau sur cette demande",
      tag: "help-request-r1-news",
      data: { url: "/requests/r1" },
    });
    expect(en.build({ ...payload, actorName: undefined }).options.body).toBe("Someone replied to your request");
    expect(fr.build({ ...payload, event: "helpful", actorName: undefined }).options.body).toBe("Votre réponse a aidé");
    // An address outside requests: the usual fallback.
    for (const url of ["/requests/", "/requestsevil/r1", "https://evil.example"]) {
      expect(en.build({ ...payload, url }).options).toMatchObject({ data: { url: "/messages" } });
    }
  });

  it("detects support, and asks iPhone users to add the site to the home screen", () => {
    const win = { PushManager: {}, Notification: {}, matchMedia: () => ({ matches: false }) } as unknown as Window;
    const desktop = { userAgent: "Mozilla/5.0 (X11; Linux) Chrome/130", serviceWorker: {}, platform: "Linux", maxTouchPoints: 0 };
    expect(detectPushSupport({ navigator: desktop as never, window: win })).toBe("supported");
    const iphone = { ...desktop, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)" };
    expect(detectPushSupport({ navigator: iphone as never, window: win })).toBe("needs_home_screen");
    expect(detectPushSupport({ navigator: { ...iphone, standalone: true } as never, window: win })).toBe("supported");
    expect(
      detectPushSupport({ navigator: { userAgent: "old", platform: "x", maxTouchPoints: 0 } as never, window: {} as Window }),
    ).toBe("unsupported");
  });

  it("decodes the VAPID key", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID_-8"))).toEqual([1, 2, 3, 255, 239]);
  });

  it("has a manifest that opens the messages", () => {
    expect(manifest()).toMatchObject({ start_url: "/messages", display: "standalone" });
  });

  it("relays config publicly and subscriptions with the session", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ enabled: false }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(cookies).mockResolvedValue({
      get: (name: string) => (name === "access_token" ? { value: "jwt" } : undefined),
    } as Awaited<ReturnType<typeof cookies>>);

    await configGet(new Request("http://localhost/api/push/config"));
    expect(fetchMock.mock.calls[0]![0]).toBe("http://api.test:4000/push/config");

    const body = JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } });
    await subscribe(new Request("http://localhost/x", { method: "POST", body }));
    expect(fetchMock.mock.calls[1]).toEqual([
      "http://api.test:4000/me/push-subscriptions",
      expect.objectContaining({ method: "POST", body, headers: expect.objectContaining({ authorization: "Bearer jwt" }) }),
    ]);
    await unsubscribe(new Request("http://localhost/x", { method: "DELETE", body: JSON.stringify({ endpoint: "e" }) }));
    expect(fetchMock.mock.calls[2]![1]).toMatchObject({ method: "DELETE" });
  });
});
