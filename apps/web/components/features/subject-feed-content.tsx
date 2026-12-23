import type { FeedResponse, Subject } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Rows } from "@allaboard/ui/components/rows";

import { FeedPagination } from "@/components/features/feed-pagination";
import { PostCard } from "@/components/features/post-card";
import { SubjectIcon } from "@/components/features/subject-icon";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import type { FeedPageParams } from "@/lib/feed-search-params";
import { getPostCardLabels } from "@/lib/post-card-labels";

type Props = {
  subject: Subject;
  feed: FeedResponse | null;
  feedError: string | null;
  params: FeedPageParams;
  notFound?: boolean;
};

export async function SubjectFeedContent({
  subject,
  feed,
  feedError,
  params,
  notFound = false,
}: Props) {
  const t = await getTranslations("subjects");
  const tFeed = await getTranslations("feed");
  const tNav = await getTranslations("nav");
  const locale = (await getLocale()) as AppLocale;
  const hasItems = Boolean(feed && feed.items.length > 0);

  const postCardLabels = await getPostCardLabels(locale);

  if (notFound) {
    return (
      <Page data-testid="subject-not-found">
        <Alert variant="destructive">
          <AlertTitle>{t("notFoundTitle")}</AlertTitle>
          <AlertDescription>{t("notFoundDescription", { slug: params.subject ?? "" })}</AlertDescription>
        </Alert>
        <div>
          <Button variant="outline" asChild>
            <Link href="/explore">{t("backToExplore")}</Link>
          </Button>
        </div>
      </Page>
    );
  }

  return (
    <Page data-testid="subject-feed-page">
      <PageHeader
        back={
          <Link href="/explore">
            {t("backToExplore")}
          </Link>
        }
        leading={
          <SubjectIcon
            icon={subject.icon}
            accentColor={subject.accentColor}
            name={subject.name}
            lit
          />
        }
        title={subject.name}
        description={subject.description}
        meta={<span>{t("postsCount", { count: subject.postsCount })}</span>}
        actions={
          <Button asChild>
            <Link href="/help/new">{tNav("newRequest")}</Link>
          </Button>
        }
      />

      <section aria-label={tFeed("sectionAria")}>
        {feedError ? (
          <Alert variant="destructive" data-testid="subject-feed-error">
            <AlertTitle>{tFeed("loadErrorTitle")}</AlertTitle>
            <AlertDescription>{feedError}</AlertDescription>
          </Alert>
        ) : null}

        {!feedError && feed && feed.items.length === 0 ? (
          <EmptyState
            data-testid="subject-feed-empty"
            title={t("emptyTitle")}
            description={t("emptyDescription", { name: subject.name })}
            action={
              <Button variant="outline" asChild>
                <Link href="/help/new">{tFeed("publishCta")}</Link>
              </Button>
            }
          />
        ) : null}

        {!feedError && hasItems ? (
          <Rows data-testid="subject-feed-list">
            {feed!.items.map((item) => (
              <li key={item.id}>
                <PostCard
                  item={item}
                  labels={postCardLabels}
                  showSocialActions
                  socialLoginReturnPath={`/subjects/${subject.slug}`}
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
            basePath={`/subjects/${subject.slug}`}
          />
        ) : null}
      </section>
    </Page>
  );
}
