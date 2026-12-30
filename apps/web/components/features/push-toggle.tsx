"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@allaboard/ui/components/button";

import {
  currentSubscription,
  detectPushSupport,
  disablePush,
  enablePush,
  fetchPushConfig,
} from "@/lib/push-client";

export type PushState = "hidden" | "needs_home_screen" | "denied" | "off" | "on" | "busy";

function BellIcon({ off }: { off?: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      <path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33" />
      {off ? <path d="m2 2 20 20" /> : null}
    </svg>
  );
}

/** Turns the notifications of messages (#241 lot 3) and missions on or off for this browser. */
export function PushToggle({ onStateChange }: { onStateChange?: (state: PushState) => void }) {
  const t = useTranslations("messages");
  const [state, setState] = useState<PushState>("hidden");

  useEffect(() => onStateChange?.(state), [state, onStateChange]);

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

  if (state === "hidden") return null;

  if (state === "needs_home_screen" || state === "denied") {
    const hint = state === "denied" ? t("pushDenied") : t("pushNeedsHomeScreen");
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground"
        aria-label={hint}
        title={hint}
        onClick={() => toast.info(hint)}
        data-testid="push-toggle"
        data-state={state}
      >
        <BellIcon off />
      </Button>
    );
  }

  const on = state === "on";
  const label = on ? t("pushOn") : t("pushOff");
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={on ? "size-8 text-primary" : "size-8 text-muted-foreground"}
      aria-label={label}
      aria-pressed={on}
      title={label}
      disabled={state === "busy"}
      data-testid="push-toggle"
      data-state={state}
      onClick={() => {
        const wasOn = on;
        setState("busy");
        void (async () => {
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
        })();
      }}
    >
      <BellIcon off={!on} />
    </Button>
  );
}
