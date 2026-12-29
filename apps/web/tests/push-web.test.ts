import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cookies } from "next/headers";

import type { MissionPushPayload } from "@allaboard/types";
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
    // Unknown event, or an address outside missions: the usual fallback.
    for (const odd of [{ event: "toString" }, { url: "/missionsevil" }, { url: "https://evil.example" }]) {
      expect(en.build({ ...payload, ...odd }).options).toMatchObject({ data: { url: "/messages" } });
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
