"use client";

import type { ConversationInboxItem, ConversationRequestState } from "@allaboard/types";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@allaboard/ui/components/tabs";
import { typeset } from "@allaboard/ui/lib/typeset";
import { cn } from "@allaboard/ui/lib/utils";

import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { fetchIgnoredRequests, requestContextKey } from "@/lib/chat-request-client";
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
  /** State of the open conversation: an ignored one is not in `items`. */
  selectedState?: ConversationRequestState;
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

function InboxList({
  items,
  selectedId,
  locale,
  empty,
}: {
  items: ConversationInboxItem[];
  selectedId: string | null;
  locale: AppLocale;
  empty: string;
}) {
  const t = useTranslations("messages");
  if (items.length === 0) {
    return <p className="m-0 p-4 text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <ul className="m-0 flex list-none flex-col px-2.5 py-2">
      {items.map((item) => {
        const active = item.id === selectedId;
        const peer = item.otherParticipant;
        const avatar = peer.avatarUrl?.trim() || null;
        const preview = inboxPreview(item, t);
        // For a request: why this person writes.
        const subject =
          item.context ?
            t(requestContextKey(item.context), { title: item.context.title })
          : item.topic;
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
                "flex items-start gap-3 rounded-md border px-3 py-3 transition-colors duration-300",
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
                {subject ? (
                  <p className="mt-0.5 mb-0 truncate text-[0.86rem] leading-snug text-copy">{subject}</p>
                ) : null}
                {preview ? (
                  <p
                    className="mt-0.5 mb-0 flex min-w-0 items-center gap-1 text-[0.86rem] leading-snug text-muted-foreground"
                    data-testid="messages-inbox-preview"
                  >
                    {mediaKind ? <InboxKindIcon kind={mediaKind} /> : null}
                    <span className="truncate">{typeset(preview)}</span>
                  </p>
                ) : null}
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
  );
}

/** The requests set aside, loaded when asked for and again when the inbox changes. */
function IgnoredRequests({
  inbox,
  selectedId,
  locale,
  initiallyOpen,
}: {
  inbox: ConversationInboxItem[];
  selectedId: string | null;
  locale: AppLocale;
  initiallyOpen: boolean;
}) {
  const t = useTranslations("messages");
  const listId = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const [items, setItems] = useState<ConversationInboxItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (initiallyOpen) setOpen(true);
  }, [initiallyOpen]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetchIgnoredRequests(controller.signal)
      .then((next) => {
        setItems(next);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [open, inbox]);

  return (
    <div className="pb-3">
      <Button
        type="button"
        variant="quiet"
        size="sm"
        className="mx-5"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((shown) => !shown)}
        data-testid="messages-ignored-toggle"
      >
        {open ? t("requestsHideIgnored") : t("requestsShowIgnored")}
      </Button>
      <div id={listId} hidden={!open}>
        {failed ? (
          <p role="alert" className="m-0 p-4 text-sm text-destructive">
            {t("requestsIgnoredError")}
          </p>
        ) : items ? (
          <InboxList
            items={items}
            selectedId={selectedId}
            locale={locale}
            empty={t("requestsIgnoredEmpty")}
          />
        ) : null}
      </div>
    </div>
  );
}

type InboxTab = "inbox" | "requests";

export function MessagesInbox({
  items: initialItems,
  selectedId,
  selectedState: initialSelectedState,
  locale,
}: Props) {
  const items = useLiveInbox(initialItems);
  const t = useTranslations("messages");
  const [query, setQuery] = useState("");
  const search = useConversationSearch(query);

  const requests = items.filter((item) => item.requestState === "pending");
  const conversations = items.filter((item) => item.requestState !== "pending");
  const selectedState =
    items.find((item) => item.id === selectedId)?.requestState ?? initialSelectedState;
  const tabOfSelected: InboxTab =
    selectedState === "pending" || selectedState === "ignored" ? "requests" : "inbox";
  const [tab, setTab] = useState<InboxTab>(tabOfSelected);
  // The open conversation stays in sight, also when its request is accepted.
  useEffect(() => {
    if (selectedId) setTab(tabOfSelected);
  }, [selectedId, tabOfSelected]);

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="messages-inbox">
      <div className="flex h-[4.5rem] shrink-0 items-center gap-2 border-b border-border px-2.5">
        <div className="min-w-0 flex-1">
          <MessagesSearchField value={query} onChange={setQuery} />
        </div>
        <PushToggle />
      </div>
      {search.active ? (
        <div className="flex-1 overflow-y-auto" aria-label={t("inboxAria")}>
          <MessagesSearchResults
            state={search.state}
            locale={locale}
            onLoadMore={() => void search.loadMore()}
          />
        </div>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as InboxTab)}
          className="min-h-0 flex-1 gap-0"
        >
          <TabsList
            variant="line"
            aria-label={t("inboxTabs")}
            className="w-full shrink-0 border-b border-border px-5"
          >
            <TabsTrigger value="inbox" data-testid="messages-tab-inbox">
              {t("inboxTab")}
            </TabsTrigger>
            <TabsTrigger value="requests" data-testid="messages-tab-requests">
              {t("requestsTab")}
              {requests.length > 0 ? (
                <Badge
                  variant="count"
                  aria-label={t("requestsCountAria", { count: requests.length })}
                  data-testid="messages-requests-count"
                >
                  {requests.length}
                </Badge>
              ) : null}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="inbox" className="min-h-0 overflow-y-auto">
            <InboxList
              items={conversations}
              selectedId={selectedId}
              locale={locale}
              empty={t("emptyInbox")}
            />
          </TabsContent>
          <TabsContent value="requests" className="min-h-0 overflow-y-auto">
            <InboxList
              items={requests}
              selectedId={selectedId}
              locale={locale}
              empty={t("requestsEmpty")}
            />
            <IgnoredRequests
              inbox={items}
              selectedId={selectedId}
              locale={locale}
              initiallyOpen={selectedState === "ignored"}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
