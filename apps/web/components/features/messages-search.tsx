"use client";

import type { ConversationSearchHit } from "@allaboard/types";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import { Input } from "@allaboard/ui/components/input";

import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import {
  SEARCH_MIN_LENGTH,
  excerptParts,
  hitHref,
  searchConversations,
} from "@/lib/chat-search-client";
import { formatShortDateTime } from "@/lib/format-datetime";

const DEBOUNCE_MS = 300;

function Icon({ path, className }: { path: string; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

const SEARCH_PATH = "M21 21l-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z";
const CLOSE_PATH = "M18 6 6 18M6 6l12 12";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error" }
  | { status: "done"; items: ConversationSearchHit[]; hasMore: boolean; page: number };

/** #241 lot 3 — search field above the inbox; results replace the list. */
export function useConversationSearch(query: string) {
  const [state, setState] = useState<State>({ status: "idle" });
  const q = query.trim();

  useEffect(() => {
    if (q.length < SEARCH_MIN_LENGTH) {
      setState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading" });
    const timer = setTimeout(() => {
      searchConversations(q, 1, controller.signal)
        .then((res) =>
          setState({ status: "done", items: res.items, hasMore: res.pagination.hasMore, page: 1 }),
        )
        .catch((error: unknown) => {
          if ((error as { name?: string }).name !== "AbortError") setState({ status: "error" });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  async function loadMore() {
    if (state.status !== "done" || !state.hasMore) return;
    const next = state.page + 1;
    try {
      const res = await searchConversations(q, next);
      setState({
        status: "done",
        items: [...state.items, ...res.items],
        hasMore: res.pagination.hasMore,
        page: next,
      });
    } catch {
      setState({ status: "error" });
    }
  }

  return { state, active: q.length >= SEARCH_MIN_LENGTH, loadMore };
}

export function MessagesSearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("messages");
  return (
    <div className="relative">
      <Icon
        path={SEARCH_PATH}
        className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onChange("");
        }}
        placeholder={t("searchPlaceholder")}
        aria-label={t("searchLabel")}
        maxLength={200}
        className="pl-8 pr-8 [&::-webkit-search-cancel-button]:appearance-none"
        data-testid="messages-search-input"
      />
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-1 top-1/2 size-7 -translate-y-1/2"
          aria-label={t("searchClear")}
          onClick={() => onChange("")}
          data-testid="messages-search-clear"
        >
          <Icon path={CLOSE_PATH} className="size-3.5" />
        </Button>
      ) : null}
    </div>
  );
}

export function MessagesSearchResults({
  state,
  locale,
  onLoadMore,
}: {
  state: State;
  locale: AppLocale;
  onLoadMore: () => void;
}) {
  const t = useTranslations("messages");
  if (state.status === "loading" || state.status === "idle") {
    return (
      <p className="m-0 p-4 text-sm text-muted-foreground" role="status">
        {t("searchLoading")}
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <p className="m-0 p-4 text-sm text-destructive" role="alert">
        {t("searchError")}
      </p>
    );
  }
  if (state.items.length === 0) {
    return (
      <p className="m-0 p-4 text-sm text-muted-foreground" data-testid="messages-search-empty">
        {t("searchEmpty")}
      </p>
    );
  }
  return (
    <div className="flex flex-col" data-testid="messages-search-results">
      <ul className="m-0 flex list-none flex-col p-2">
        {state.items.map((hit) => (
          <li key={`${hit.source}-${hit.messageId}-${hit.annotationId ?? ""}-${hit.createdAt}`}>
            <Link
              href={hitHref(hit)}
              className="flex flex-col gap-0.5 rounded-md px-3 py-2.5 transition-colors duration-300 hover:bg-muted"
              data-testid="messages-search-hit"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-[600] text-foreground">
                  {hit.otherParticipant.displayName}
                </span>
                <span className="shrink-0 text-[0.72rem] text-muted-foreground">
                  {formatShortDateTime(hit.createdAt, locale)}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {hit.source === "message"
                  ? hit.authorName
                  : t(hit.source === "annotation" ? "searchInAnnotation" : "searchInReply", {
                      name: hit.authorName,
                    })}
              </span>
              <span className="line-clamp-3 text-xs text-muted-foreground">
                {excerptParts(hit).map((part, index) =>
                  part.match ? (
                    <mark key={index} className="rounded-[0.2rem] bg-primary/20 px-0.5 text-primary">
                      {part.text}
                    </mark>
                  ) : (
                    <span key={index}>{part.text}</span>
                  ),
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {state.hasMore ? (
        <Button
          type="button"
          variant="quiet"
          size="sm"
          className="mx-4 mb-3"
          onClick={onLoadMore}
          data-testid="messages-search-more"
        >
          {t("searchMore")}
        </Button>
      ) : null}
    </div>
  );
}
