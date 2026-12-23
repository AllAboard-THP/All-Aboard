"use client";

import type { ConversationInboxItem } from "@allaboard/types";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Badge } from "@allaboard/ui/components/badge";
import { cn } from "@allaboard/ui/lib/utils";

import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatShortDateTime } from "@/lib/format-datetime";
import { useLiveInbox } from "@/lib/use-live-inbox";
import { PushToggle } from "@/components/features/push-toggle";
import {
  MessagesSearchField,
  MessagesSearchResults,
  useConversationSearch,
} from "@/components/features/messages-search";

type Props = {
  items: ConversationInboxItem[];
  selectedId: string | null;
  locale: AppLocale;
};

function participantInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function inboxPreview(
  item: ConversationInboxItem,
  t: (
    key: "previewVoice" | "previewVideo" | "previewImage" | "previewFile" | "messageDeleted",
  ) => string,
): string {
  const lastMessage = item.lastMessage;
  if (lastMessage?.deletedAt) {
    return t("messageDeleted");
  }
  if (lastMessage?.kind === "image" && !lastMessage.body) {
    return t("previewImage");
  }
  if (lastMessage?.kind === "file" && !lastMessage.body) {
    return lastMessage.attachment?.name ?? t("previewFile");
  }
  if (lastMessage?.kind === "audio" && !lastMessage.body) {
    return t("previewVoice");
  }
  if (lastMessage?.kind === "video" && !lastMessage.body) {
    return t("previewVideo");
  }
  if (lastMessage?.body) {
    return lastMessage.body;
  }
  if (item.topic) {
    return item.topic;
  }
  return "";
}

function InboxKindIcon({ kind }: { kind: "audio" | "video" }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-3.5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-testid="messages-inbox-kind"
      data-kind={kind}
    >
      {kind === "audio" ? (
        <>
          <path d="M12 19v3" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <rect x="9" y="2" width="6" height="13" rx="3" />
        </>
      ) : (
        <>
          <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
          <rect x="2" y="6" width="14" height="12" rx="2" />
        </>
      )}
    </svg>
  );
}

export function MessagesInbox({ items: initialItems, selectedId, locale }: Props) {
  const items = useLiveInbox(initialItems);
  const t = useTranslations("messages");
  const [query, setQuery] = useState("");
  const search = useConversationSearch(query);

  return (
    <div className="flex min-h-0 flex-col" data-testid="messages-inbox">
      <div className="flex h-[4.5rem] shrink-0 items-center gap-2 border-b border-border px-4">
        <div className="min-w-0 flex-1">
          <MessagesSearchField value={query} onChange={setQuery} />
        </div>
        <PushToggle />
      </div>
      <div
        className="flex-1 overflow-y-auto"
        aria-label={t("inboxAria")}
      >
        {search.active ? (
          <MessagesSearchResults
            state={search.state}
            locale={locale}
            onLoadMore={() => void search.loadMore()}
          />
        ) : items.length === 0 ? (
          <p className="m-0 p-4 text-sm text-muted-foreground">
            {t("emptyInbox")}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-2">
            {items.map((item) => {
              const active = item.id === selectedId;
              const peer = item.otherParticipant;
              const avatar = peer.avatarUrl?.trim() || null;
              const preview = inboxPreview(item, t);
              const mediaKind =
                !item.lastMessage?.deletedAt &&
                (item.lastMessage?.kind === "audio" ||
                  item.lastMessage?.kind === "video")
                  ? item.lastMessage.kind
                  : null;

              return (
                <li key={item.id}>
                  <Link
                    href={`/messages/${item.id}`}
                    className={cn(
                      "flex items-center gap-3 rounded-md border px-3 py-3.5 transition-colors duration-300",
                      active ?
                        "border-arrival-line bg-accent"
                      : "border-transparent hover:bg-muted",
                    )}
                    aria-current={active ? "true" : undefined}
                    data-testid="messages-inbox-item"
                  >
                    {avatar ?
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatar}
                        alt={peer.displayName}
                        className="size-10 shrink-0 rounded-full object-cover"
                      />
                    : <div
                        aria-hidden
                        className="flex size-10 shrink-0 items-center justify-center rounded-full border border-arrival-line bg-accent text-xs font-[600] text-accent-foreground"
                      >
                        {participantInitials(peer.displayName)}
                      </div>
                    }
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[0.95rem] font-[600] text-foreground">
                          {peer.displayName}
                        </span>
                        <span className="shrink-0 text-meta text-muted-foreground">
                          {formatShortDateTime(item.updatedAt, locale)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex min-w-0 items-baseline gap-2 text-meta text-muted-foreground">
                        {item.topic ? (
                          <span className="max-w-[50%] shrink-0 truncate text-copy">{item.topic}</span>
                        ) : null}
                        {preview ? (
                          <p
                            className="m-0 flex min-w-0 items-center gap-1"
                            data-testid="messages-inbox-preview"
                          >
                            {mediaKind ? <InboxKindIcon kind={mediaKind} /> : null}
                            <span className="truncate">{preview}</span>
                          </p>
                        ) : null}
                      </div>
                    </div>
                    {item.unreadCount > 0 ? (
                      <Badge
                        variant="count"
                        data-testid="messages-inbox-unread"
                      >
                        {item.unreadCount}
                      </Badge>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
