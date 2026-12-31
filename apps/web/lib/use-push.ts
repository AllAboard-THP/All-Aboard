"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  currentSubscription,
  detectPushSupport,
  disablePush,
  enablePush,
  fetchPushConfig,
} from "@/lib/push-client";

export type PushState =
  /** Not known yet, not supported, or off on the server: show nothing. */
  | "hidden"
  | "needs_home_screen"
  | "denied"
  | "off"
  | "on"
  | "busy";

/**
 * The notifications of this browser, for every button that turns them on or
 * off. One permission covers messages, replies and missions.
 */
export function usePush() {
  const t = useTranslations("messages");
  const [state, setState] = useState<PushState>("hidden");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const support = detectPushSupport();
      if (support === "unsupported") return;
      const config = await fetchPushConfig().catch(() => ({ enabled: false }));
      if (cancelled || !config.enabled) return;
      if (support === "needs_home_screen") {
        setState("needs_home_screen");
        return;
      }
      if (Notification.permission === "denied") {
        setState("denied");
        return;
      }
      const subscription = await currentSubscription().catch(() => null);
      if (!cancelled) setState(subscription ? "on" : "off");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /** Why a click cannot turn them on here, if so. */
  const hint =
    state === "denied" ? t("pushDenied")
    : state === "needs_home_screen" ? t("pushNeedsHomeScreen")
    : null;

  /** Turns them on or off, or explains why it cannot. Needs a click. */
  const toggle = useCallback(async () => {
    if (hint) {
      toast.info(hint);
      return;
    }
    const wasOn = state === "on";
    setState("busy");
    try {
      if (wasOn) {
        await disablePush();
        setState("off");
        toast.success(t("pushDisabled"));
        return;
      }
      const result = await enablePush();
      if (result === "enabled") {
        setState("on");
        toast.success(t("pushEnabled"));
      } else if (result === "denied") {
        setState("denied");
        toast.info(t("pushDenied"));
      } else {
        setState("hidden");
      }
    } catch (error) {
      console.error("push toggle failed", error);
      setState(wasOn ? "on" : "off");
      // Chrome's "Registration failed - push service error": the browser cannot reach
      // its push service (Brave default, VPN, DNS blocker), not something to retry.
      const blocked = error instanceof DOMException && error.name === "AbortError";
      toast.error(t(blocked ? "pushServiceBlocked" : "pushError"));
    }
  }, [hint, state, t]);

  return { state, hint, toggle };
}
