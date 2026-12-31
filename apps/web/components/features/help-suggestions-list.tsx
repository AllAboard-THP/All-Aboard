import type { HelpSuggestionsResponse } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Button } from "@allaboard/ui/components/button";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Rows } from "@allaboard/ui/components/rows";

import { FeedPagination } from "@/components/features/feed-pagination";
import { PostCard, type PostCardLabels } from "@/components/features/post-card";
import { Link } from "@/i18n/navigation";
import { FEED_DEFAULT_LIMIT, feedHref, type FeedPageParams } from "@/lib/feed-search-params";

const HERE = feedHref({ state: "for_you", page: 1, limit: FEED_DEFAULT_LIMIT });

/** `/feed?state=for_you`: every request that matches the member, and what it is based on. */
export async function HelpSuggestionsList({
  suggestions,
  signedIn,
  params,
  labels,
}: {
  suggestions: HelpSuggestionsResponse | null;
  signedIn: boolean;
  params: FeedPageParams;
  labels: PostCardLabels;
}) {
  const t = await getTranslations("feed.suggestions");

  if (!signedIn || !suggestions) {
    return (
      <EmptyState
        data-testid="suggestions-signed-out"
        title={t("signInTitle")}
        action={
          <Button variant="outline" asChild>
            <Link href={`/login?returnTo=${encodeURIComponent(HERE)}`}>{t("signIn")}</Link>
          </Button>
        }
      />
    );
  }

  const { items, topics, pagination } = suggestions;
  if (topics.length === 0) {
    return (
      <EmptyState
        data-testid="suggestions-unknown"
        title={t("unknownTitle")}
        description={t("unknownDescription")}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/missions">{t("followSkills")}</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/projects/new">{t("addProject")}</Link>
            </Button>
          </div>
        }
      />
    );
  }

  const basis = (
    <p className="mt-0 mb-4 max-w-[42rem] text-sm leading-relaxed text-muted-foreground" data-testid="suggestions-basis">
      {t("basis", { topics: topics.join(", ") })}
    </p>
  );
  if (items.length === 0) {
    return (
      <>
        {basis}
        <EmptyState
          data-testid="suggestions-empty"
          title={t("emptyTitle")}
          action={
            <Button variant="outline" asChild>
              <Link href={feedHref({ state: "unanswered", page: 1, limit: params.limit })}>
                {t("seeUnanswered")}
              </Link>
            </Button>
          }
        />
      </>
    );
  }
  return (
    <>
      {basis}
      <Rows data-testid="suggestions-list">
        {items.map(({ request, topics: why }) => (
          <li key={request.id}>
            <PostCard
              item={request}
              labels={labels}
              note={t("why", { topics: why.join(", ") })}
              showSocialActions
              socialLoginReturnPath="/"
            />
          </li>
        ))}
      </Rows>
      <FeedPagination
        params={params}
        page={pagination.page}
        limit={pagination.limit}
        total={pagination.total}
      />
    </>
  );
}
