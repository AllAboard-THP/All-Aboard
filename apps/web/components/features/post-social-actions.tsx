"use client";

import { BookmarkIcon, HeartIcon } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AuthMeResponse } from "@allaboard/types";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import { cn } from "@allaboard/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import {
  ApiRequestError,
  mapApiError,
} from "@/lib/map-api-error";
import {
  fetchMyBookmarks,
  toggleBookmark,
  toggleLike,
} from "@/lib/social-client";

const MY_BOOKMARKS_QUERY_KEY = ["my-bookmarks"] as const;

async function fetchAuthMe(): Promise<AuthMeResponse | null> {
  const res = await fetch("/api/auth/me", { credentials: "include" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`Auth me ${res.status}`);
  return (await res.json()) as AuthMeResponse;
}

type Props = {
  helpRequestId: string;
  initialLikesCount?: number;
  /** Skip bookmark prefetch when the list is already bookmarked (e.g. /me/bookmarks). */
  defaultBookmarked?: boolean;
  loginReturnPath: string;
  /** In a list: icons and count, the words show on hover and to screen readers. */
  compact?: boolean;
  className?: string;
};

export function PostSocialActions({
  helpRequestId,
  initialLikesCount = 0,
  defaultBookmarked,
  loginReturnPath,
  compact = false,
  className,
}: Props) {
  const t = useTranslations("social");
  const tErrors = useTranslations("errors");
  const queryClient = useQueryClient();
  const [likesCount, setLikesCount] = useState(initialLikesCount);
  const [liked, setLiked] = useState<boolean | null>(null);
  const [bookmarked, setBookmarked] = useState<boolean | null>(
    defaultBookmarked ?? null,
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const authQuery = useQuery({
    queryKey: ["auth-me"],
    queryFn: fetchAuthMe,
    staleTime: 60_000,
  });

  const isAuthenticated = Boolean(authQuery.data);
  const loginHref = `/login?returnTo=${encodeURIComponent(loginReturnPath)}`;

  const bookmarksQuery = useQuery({
    queryKey: MY_BOOKMARKS_QUERY_KEY,
    queryFn: fetchMyBookmarks,
    enabled: isAuthenticated && defaultBookmarked === undefined,
    staleTime: 30_000,
  });

  useEffect(() => {
    setLikesCount(initialLikesCount);
  }, [initialLikesCount]);

  useEffect(() => {
    if (defaultBookmarked !== undefined) {
      setBookmarked(defaultBookmarked);
      return;
    }
    if (!bookmarksQuery.data) return;
    const ids = new Set(bookmarksQuery.data.items.map((item) => item.id));
    setBookmarked(ids.has(helpRequestId));
  }, [bookmarksQuery.data, defaultBookmarked, helpRequestId]);

  const likeMutation = useMutation({
    mutationFn: () => toggleLike(helpRequestId),
    onMutate: () => setActionError(null),
    onSuccess: (data) => {
      setLiked(data.liked);
      setLikesCount(data.likesCount);
    },
    onError: (error) => {
      setActionError(formatActionError(error, tErrors));
    },
  });

  const bookmarkMutation = useMutation({
    mutationFn: () => toggleBookmark(helpRequestId),
    onMutate: () => setActionError(null),
    onSuccess: (data) => {
      setBookmarked(data.bookmarked);
      void queryClient.invalidateQueries({ queryKey: MY_BOOKMARKS_QUERY_KEY });
    },
    onError: (error) => {
      setActionError(formatActionError(error, tErrors));
    },
  });

  const pending = likeMutation.isPending || bookmarkMutation.isPending;

  if (!isAuthenticated && !authQuery.isPending && compact) {
    return (
      <Link
        href={loginHref}
        aria-label={t("loginToReact")}
        title={t("loginToReact")}
        className={cn(
          "-my-1.5 inline-flex h-8 items-center gap-4 self-end text-meta text-copy transition-colors duration-300 hover:text-primary [&_svg]:size-3.5",
          className,
        )}
        data-testid="post-social-login-hint"
      >
        <span className="inline-flex items-center gap-2 tabular-nums">
          <HeartIcon aria-hidden />
          <span className="min-w-[0.6rem]">{likesCount > 0 ? likesCount : null}</span>
        </span>
        <BookmarkIcon aria-hidden />
      </Link>
    );
  }

  if (!isAuthenticated && !authQuery.isPending) {
    return (
      <div
        className={cn("flex flex-wrap items-center gap-2", className)}
        data-testid="post-social-login-hint"
      >
        <p className="m-0 text-meta text-muted-foreground">
          {t.rich("loginHint", {
            link: () => (
              <Link href={loginHref} className="link">
                {t("loginLink")}
              </Link>
            ),
          })}
        </p>
      </div>
    );
  }

  return (
    <div
      // In a row, the icons sit on the last line of the facts.
      className={cn("flex flex-col gap-1", compact && "-my-1.5 self-end", className)}
      data-testid="post-social-actions"
    >
      <div className={cn("-mx-2 flex flex-wrap items-center", !compact && "gap-1")}>
        <Button
          type="button"
          variant="choice"
          size="sm"
          className="h-8 px-2 text-meta has-[>svg]:px-2 aria-pressed:border-transparent aria-pressed:bg-transparent [&_svg]:size-3.5"
          disabled={pending || authQuery.isPending}
          aria-pressed={liked === true}
          aria-label={t("likeAria", { count: likesCount })}
          title={compact ? t("likeLabel", { count: 0 }) : undefined}
          data-testid="post-like-button"
          onClick={() => likeMutation.mutate()}
        >
          <HeartIcon className={cn(liked && "fill-current")} />
          <span className={compact ? "sr-only" : undefined}>
            {t("likeLabel", { count: likesCount })}
          </span>
          {compact ? (
            // The hearts of a list stay in one column, with or without a number.
            <span className="min-w-[0.6rem] text-left tabular-nums" aria-hidden>
              {likesCount > 0 ? likesCount : null}
            </span>
          ) : null}
        </Button>
        <Button
          type="button"
          variant="choice"
          size="sm"
          className="h-8 px-2 text-meta has-[>svg]:px-2 aria-pressed:border-transparent aria-pressed:bg-transparent [&_svg]:size-3.5"
          disabled={pending || authQuery.isPending}
          aria-pressed={bookmarked === true}
          aria-label={
            bookmarked
              ? t("bookmarkRemoveAria")
              : t("bookmarkAddAria")
          }
          title={compact ? (bookmarked ? t("bookmarkedLabel") : t("bookmarkLabel")) : undefined}
          data-testid="post-bookmark-button"
          onClick={() => bookmarkMutation.mutate()}
        >
          <BookmarkIcon className={cn(bookmarked && "fill-current")} />
          <span className={compact ? "sr-only" : undefined}>
            {bookmarked ? t("bookmarkedLabel") : t("bookmarkLabel")}
          </span>
        </Button>
      </div>
      {actionError ? (
        <p className="m-0 text-meta text-destructive" role="alert">
          {actionError}
        </p>
      ) : null}
    </div>
  );
}

function formatActionError(
  error: unknown,
  tErrors: (key: string) => string,
): string {
  if (error instanceof ApiRequestError) {
    return tErrors(
      mapApiError({
        status: error.status,
        body: { error: error.code },
      }),
    );
  }
  return tErrors("unknown");
}
