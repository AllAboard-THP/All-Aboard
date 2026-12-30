"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { Button } from "@allaboard/ui/components/button";

import { usePush, type PushState } from "@/lib/use-push";

export function BellIcon({ off }: { off?: boolean }) {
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

/** Turns the notifications of messages (#241 lot 3), replies and missions on or off for this browser. */
export function PushToggle({ onStateChange }: { onStateChange?: (state: PushState) => void }) {
  const t = useTranslations("messages");
  const { state, hint, toggle } = usePush();

  useEffect(() => {
    onStateChange?.(state);
  }, [state, onStateChange]);

  if (state === "hidden") return null;

  if (hint) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground"
        aria-label={hint}
        title={hint}
        onClick={() => void toggle()}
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
      onClick={() => void toggle()}
    >
      <BellIcon off={!on} />
    </Button>
  );
}
