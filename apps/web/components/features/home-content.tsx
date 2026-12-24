import type { FeedResponse, Subject } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageColumns, PageHeader } from "@allaboard/ui/components/page-header";
import { Rows } from "@allaboard/ui/components/rows";

import { FeedFilters } from "@/components/features/feed-filters";
import { FeedPagination } from "@/components/features/feed-pagination";
import { PostCard } from "@/components/features/post-card";
import { UnansweredWidget } from "@/components/features/unanswered-widget";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import type { FeedPageParams } from "@/lib/feed-search-params";
import { getPostCardLabels } from "@/lib/post-card-labels";

type Props = {
  feed: FeedResponse | null;
  feedError: string | null;
  subjects: Subject[];
  params: FeedPageParams;
};

export async function HomeContent({
  feed,
  feedError,
  subjects,
  params,
}: Props) {
  const t = await getTranslations("feed");
  const tNav = await getTranslations("nav");
  const locale = (await getLocale()) as AppLocale;
  const hasItems = Boolean(feed && feed.items.length > 0);
  // The aside is for what the first screen of the list does not show.
  const firstRows = new Set(feed?.items.slice(0, 4).map((item) => item.id));
  const unanswered = (feed?.widgets?.unanswered ?? []).filter((item) => !firstRows.has(item.id));

  const postCardLabels = await getPostCardLabels(locale);

  return (
    <Page width="aside">
      <PageHeader
        title={t("title")}
        description={t("description")}
        descriptionOnPhone={false}
        actions={
          <Button asChild>
            <Link href="/help/new">{tNav("newRequest")}</Link>
          </Button>
        }
      />

      <FeedFilters subjects={subjects} params={params} />

      <PageColumns>
        <section aria-label={t("sectionAria")} className="min-w-0">
          {feedError ? (
            <Alert variant="destructive" data-testid="feed-ssr-error">
              <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
              <AlertDescription>{feedError}</AlertDescription>
            </Alert>
          ) : null}

          {!feedError && feed && feed.items.length === 0 ? (
            <EmptyState
              data-testid="feed-empty"
              title={t("emptyTitle")}
              description={t("emptyDescription")}
              action={
                <Button variant="outline" asChild>
                  <Link href="/help/new">{t("publishCta")}</Link>
                </Button>
              }
            />
          ) : null}

          {!feedError && hasItems ? (
            <Rows data-testid="feed-ssr-list">
              {feed!.items.map((item) => (
                <li key={item.id}>
                  <PostCard
                    item={item}
                    labels={postCardLabels}
                    showSocialActions
                    socialLoginReturnPath="/"
                  />
                </li>
              ))}
            </Rows>
          ) : null}

          {!feedError && feed?.pagination ? (
            <FeedPagination
              params={params}
              page={feed.pagination.page}
              limit={feed.pagination.limit}
              total={feed.pagination.total}
            />
          ) : null}
        </section>

        {!feedError && unanswered.length > 0 ? (
          <UnansweredWidget items={unanswered} labels={postCardLabels} />
        ) : null}
      </PageColumns>
    </Page>
  );
}
