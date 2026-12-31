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
import { FeedProjectCard } from "@/components/features/feed-project-card";
import { PostCard } from "@/components/features/post-card";
import { UnansweredWidget } from "@/components/features/unanswered-widget";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { feedEntries } from "@/lib/feed-entries";
import { feedHref, listsRequestsOnly, type FeedPageParams } from "@/lib/feed-search-params";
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
  const entries = feed ? feedEntries(feed) : [];
  const listed = listsRequestsOnly(params) ? "requests" : (params.type ?? "all");
  // The aside is for what the first screen of the list does not show.
  const firstRows = new Set(
    entries.slice(0, 4).map((entry) => (entry.kind === "request" ? entry.request.id : null)),
  );
  // Nor for what the list already holds.
  const unanswered =
    params.state === "unanswered" ? []
    : (feed?.widgets?.unanswered ?? []).filter((item) => !firstRows.has(item.id));
  const { state } = params;
  const empty =
    params.q ? { title: t("emptySearchTitle") }
    : state && (params.subject || params.tag) ? { title: t("emptyFiltersTitle") }
    : state ? { title: t(`emptyState.${state}`) }
    : listed === "projects" ?
      { title: t("emptyProjectsTitle"), description: t("emptyProjectsDescription") }
    : { title: t("emptyTitle"), description: t("emptyDescription") };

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
        <section aria-label={t("mixedAria")} className="min-w-0">
          {feedError ? (
            <Alert variant="destructive" data-testid="feed-ssr-error">
              <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
              <AlertDescription>{feedError}</AlertDescription>
            </Alert>
          ) : null}

          {!feedError && feed && entries.length === 0 ? (
            <EmptyState
              data-testid="feed-empty"
              title={empty.title}
              description={empty.description}
              action={
                <Button variant="outline" asChild>
                  {state ?
                    <Link href={feedHref({ type: "requests", page: 1, limit: params.limit })}>
                      {t("showAllRequests")}
                    </Link>
                  : listed === "projects" ?
                    <Link href="/projects/new">{t("addProjectCta")}</Link>
                  : <Link href="/help/new">{t("publishCta")}</Link>}
                </Button>
              }
            />
          ) : null}

          {!feedError && entries.length > 0 ? (
            <Rows data-testid="feed-ssr-list">
              {entries.map((entry) =>
                entry.kind === "project" ?
                  <li key={entry.project.project.id}>
                    <FeedProjectCard item={entry.project} labels={postCardLabels} />
                  </li>
                : <li key={entry.request.id}>
                    <PostCard
                      item={entry.request}
                      labels={postCardLabels}
                      showSocialActions
                      socialLoginReturnPath="/"
                    />
                  </li>,
              )}
            </Rows>
          ) : null}

          {!feedError && feed?.pagination ? (
            <FeedPagination
              params={params}
              page={feed.pagination.page}
              limit={feed.pagination.limit}
              total={feed.pagination.total}
              counts={listed}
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
