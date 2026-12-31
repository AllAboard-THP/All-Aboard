import type { FeedResponse, HelpSuggestionsResponse, Subject } from "@allaboard/types";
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
import { HelpSuggestionsList } from "@/components/features/help-suggestions-list";
import { HelpSuggestionsPanel } from "@/components/features/help-suggestions-panel";
import { UnansweredWidget } from "@/components/features/unanswered-widget";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { feedEntries } from "@/lib/feed-entries";
import { feedHref, listsRequestsOnly, type FeedPageParams } from "@/lib/feed-search-params";
import { getPostCardLabels } from "@/lib/post-card-labels";

type Props = {
  feed: FeedResponse | null;
  feedError: string | null;
  /** For a member: the whole list with `for_you`, else a few for the panel. */
  suggestions?: HelpSuggestionsResponse | null;
  signedIn?: boolean;
  subjects: Subject[];
  params: FeedPageParams;
};

/** Beside the list: three at most, without what its first screen already shows. */
function suggested(suggestions: HelpSuggestionsResponse | null, shown: ReadonlySet<string | null>) {
  return (suggestions?.items ?? []).filter(({ request }) => !shown.has(request.id)).slice(0, 3);
}

export async function HomeContent({
  feed,
  feedError,
  suggestions = null,
  signedIn = false,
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
  const forYou = state === "for_you";
  const helpHere = forYou ? [] : suggested(suggestions, firstRows);
  const empty =
    params.q ? { title: t("emptySearchTitle") }
    : state === "for_you" ? { title: "" }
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

      <FeedFilters subjects={subjects} params={params} signedIn={signedIn} />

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

          {!feedError && forYou ? (
            <HelpSuggestionsList
              suggestions={suggestions}
              signedIn={signedIn}
              params={params}
              labels={postCardLabels}
            />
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

        {!feedError && (helpHere.length > 0 || unanswered.length > 0) ? (
          <aside aria-label={t("asideAria")} className="flex flex-col gap-6">
            {helpHere.length > 0 ? (
              <HelpSuggestionsPanel items={helpHere} labels={postCardLabels} />
            ) : null}
            <UnansweredWidget
              items={unanswered.filter((item) => !helpHere.some(({ request }) => request.id === item.id))}
              labels={postCardLabels}
            />
          </aside>
        ) : null}
      </PageColumns>
    </Page>
  );
}
