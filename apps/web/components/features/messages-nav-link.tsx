"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";

import { Link, usePathname } from "@/i18n/navigation";

const MESSAGES_HREF = "/messages";

function isMessagesActive(pathname: string | null): boolean {
  if (!pathname) return false;
  return pathname === MESSAGES_HREF || pathname.startsWith(`${MESSAGES_HREF}/`);
}

export function MessagesNavLink() {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/conversations", { cache: "no-store", credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (data: { items?: Array<{ unreadCount?: number; requestState?: string }> } | null) => {
          if (cancelled || !data?.items) return;
          const total = data.items.reduce(
            // Message requests have their own count, in the inbox.
            (sum, item) => sum + (item.requestState === "pending" ? 0 : (item.unreadCount ?? 0)),
            0,
          );
          setUnreadCount(total);
        },
      )
      .catch(() => {
        /* unauthenticated users ignore */
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  const active = isMessagesActive(pathname);

  return (
    <Button
      variant="choice"
      size="sm"
      asChild
    >
      <Link href={MESSAGES_HREF} aria-current={active ? "page" : undefined}>
        <span className="inline-flex items-center gap-1.5">
          {t("messages")}
          {unreadCount > 0 ?
            <Badge
              variant="count"
              data-testid="messages-notification-badge"
              aria-label={t("messagesUnreadAria", { count: unreadCount })}
            >
              {unreadCount}
            </Badge>
          : null}
        </span>
      </Link>
    </Button>
  );
}
