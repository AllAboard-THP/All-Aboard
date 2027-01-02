"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";

/** Copies the address of the page, without what follows `?` or `#`. */
export function CopyLinkButton() {
  const t = useTranslations("common");
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.origin + window.location.pathname);
      setState("copied");
      window.setTimeout(() => setState("idle"), 3000);
    } catch {
      // No permission, or a page without https: the address bar still has it.
      setState("failed");
    }
  }

  return (
    <Button variant="outline" onClick={() => void copy()} data-testid="copy-link">
      <span aria-live="polite">
        {state === "copied" ? t("linkCopied")
        : state === "failed" ? t("copyLinkFailed")
        : t("copyLink")}
      </span>
    </Button>
  );
}
