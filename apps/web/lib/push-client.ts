/**
 * #241 lot 3 — web push in the browser: support check, subscribe and
 * unsubscribe this browser through the BFF.
 */
import type { PushConfigResponse } from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

export const SERVICE_WORKER_URL = "/sw.js";

export type PushSupport =
  | "supported"
  /** iPhone or iPad Safari outside the home screen app: push is not offered. */
  | "needs_home_screen"
  | "unsupported";

type Env = {
  navigator?: Navigator & { standalone?: boolean };
  window?: Window;
};

export function detectPushSupport(env: Env = globalThis as Env): PushSupport {
  const nav = env.navigator;
  const win = env.window;
  if (!nav || !win) return "unsupported";
  const hasApis = "serviceWorker" in nav && "PushManager" in win && "Notification" in win;
  const ios = /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  const standalone =
    nav.standalone === true || win.matchMedia?.("(display-mode: standalone)").matches === true;
  if (ios && !standalone) return "needs_home_screen";
  return hasApis ? "supported" : "unsupported";
}

/** VAPID keys are base64url; PushManager wants the raw bytes. */
export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = base64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function fetchPushConfig(): Promise<PushConfigResponse> {
  const res = await fetch("/api/push/config", { cache: "no-store" });
  if (!res.ok) return { enabled: false };
  return (await res.json()) as PushConfigResponse;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL);
  return existing ?? navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: "/" });
}

/** This browser's subscription, if any. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  const existing = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL);
  return existing ? existing.pushManager.getSubscription() : null;
}

export type EnableResult = "enabled" | "denied" | "disabled_on_server";

/** Asks permission (needs a click), subscribes this browser and saves it. */
export async function enablePush(): Promise<EnableResult> {
  const config = await fetchPushConfig();
  if (!config.enabled || !config.publicKey) return "disabled_on_server";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const subscription =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.publicKey) as BufferSource,
    }));
  const res = await fetch("/api/me/push-subscriptions", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!res.ok) throwFromApiResponse(res.status, await res.text());
  return "enabled";
}

/** Unsubscribes this browser and forgets it on the server. */
export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  const { endpoint } = subscription;
  await subscription.unsubscribe();
  await fetch("/api/me/push-subscriptions", {
    method: "DELETE",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint }),
  });
}
