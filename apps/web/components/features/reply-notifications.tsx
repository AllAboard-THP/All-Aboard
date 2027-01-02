"use client";

import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { BellIcon } from "@/components/features/push-toggle";
import { Link } from "@/i18n/navigation";
import { usePush } from "@/lib/use-push";

/**
 * On an open request, for its author: how they will hear about replies
 * (help-requests.md). Shows nothing where the browser or the server has no push.
 */
export function ReplyNotifications({
  wanted,
}: {
  /** The option of the profile. */
  wanted: boolean;
}) {
  const t = useTranslations("helpRequest");
  const { state, hint, toggle } = usePush();

  if (state === "hidden") return null;

  if (!wanted) {
    return (
      <p className="m-0 text-sm text-muted-foreground" data-testid="reply-notifications" data-state="option_off">
        {t.rich("repliesOptionOff", {
          link: (chunks) => (
            <Link href="/profile" className="link">
              {chunks}
            </Link>
          ),
        })}
      </p>
    );
  }

  if (state === "on") {
    return (
      <p
        className="m-0 flex items-center gap-1.5 py-1.5 text-sm leading-none text-muted-foreground"
        data-testid="reply-notifications"
        data-state={state}
      >
        <BellIcon />
        {t("repliesNotified")}
      </p>
    );
  }

  return (
    <Button
      type="button"
      variant="quiet"
      size="sm"
      // On the left edge of the buttons above, like the line that replaces it.
      className="has-[>svg]:px-0"
      title={hint ?? undefined}
      disabled={state === "busy"}
      onClick={() => void toggle()}
      data-testid="reply-notifications"
      data-state={state}
    >
      <BellIcon />
      {t("notifyReplies")}
    </Button>
  );
}
