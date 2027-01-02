import type {
  HelpRequest,
  MentorDashboardResponse,
  MentorFeedResponse,
  Resource,
} from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Panel, PanelNote } from "@allaboard/ui/components/panel";
import {
  Node,
  Row,
  RowFooter,
  RowMeta,
  Rows,
  RowText,
  RowTitle,
} from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { authorLine, readableAuthor } from "@/components/features/author-profile-link";
import { MentorResourceReviewActions } from "@/components/features/mentor-resource-review-actions";
import { ResourceCard } from "@/components/features/resource-card";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { excerpt } from "@/lib/excerpt";
import { formatShortDateTime } from "@/lib/format-datetime";

type Props = {
  dashboard: MentorDashboardResponse | null;
  dashboardError: string | null;
  feed: MentorFeedResponse | null;
  feedError: string | null;
};

async function PendingResourceRow({
  resource,
  locale,
}: {
  resource: Resource;
  locale: AppLocale;
}) {
  const tCommon = await getTranslations("common");
  return (
    <Row
      data-testid="mentor-pending-resource"
      node={<Node />}
      head={
        resource.subject ? (
          <RowMeta className="mb-1">
            <b>{resource.subject.name}</b>
          </RowMeta>
        ) : undefined
      }
      footer={
        <RowFooter
          meta={
            <>
              <Link href={`/users/${resource.authorId}`}>{authorLine(resource, tCommon)}</Link>
              <span>{formatShortDateTime(resource.createdAt, locale)}</span>
              {resource.tags?.length ? (
                <span>{resource.tags.map((tag) => `#${tag}`).join(" ")}</span>
              ) : null}
            </>
          }
        >
          <MentorResourceReviewActions resourceId={resource.id} />
        </RowFooter>
      }
    >
      <RowTitle as="h3">{typesetTitle(resource.title)}</RowTitle>
      <RowText className="line-clamp-2">{excerpt(resource.body, 200)}</RowText>
    </Row>
  );
}

async function HelpQueueRow({
  item,
  locale,
  helpCta,
}: {
  item: HelpRequest;
  locale: AppLocale;
  helpCta: string;
}) {
  const tCommon = await getTranslations("common");
  const tPostCard = await getTranslations("postCard");
  const author = readableAuthor(item);

  return (
    <Row
      data-testid="mentor-help-queue-item"
      node={<Node />}
      status={
        item.responsesCount === undefined ? undefined
        : item.responsesCount > 0 ? tPostCard("inDiscussion")
        : <span className="text-muted-foreground">{tPostCard("unanswered")}</span>
      }
      head={
        item.urgent || item.subject ? (
          <RowMeta className="mb-1">
            {item.urgent ? <Badge variant="destructive">{tPostCard("urgent")}</Badge> : null}
            {item.subject ? <b>{item.subject.name}</b> : null}
          </RowMeta>
        ) : undefined
      }
      footer={
        <RowFooter
          meta={
            <>
              {author ? <span>{tCommon("author", { authorId: author })}</span> : null}
              <span>{formatShortDateTime(item.createdAt, locale)}</span>
            </>
          }
        >
          <Button size="sm" variant="soft" asChild>
            <Link href={`/requests/${item.id}`}>{helpCta}</Link>
          </Button>
        </RowFooter>
      }
    >
      <RowTitle as="h3">{typesetTitle(item.title)}</RowTitle>
      {item.body ? <RowText className="line-clamp-2">{excerpt(item.body, 150)}</RowText> : null}
    </Row>
  );
}

export async function MentorDashboardContent({
  dashboard,
  dashboardError,
  feed,
  feedError,
}: Props) {
  const t = await getTranslations("mentor");
  const tFeed = await getTranslations("feed");
  const tCommon = await getTranslations("common");
  const locale = (await getLocale()) as AppLocale;

  const stats = dashboard?.stats;
  const pendingCount = stats?.pendingResourcesCount ?? 0;
  const helpCount = stats?.helpMentorQueueCount ?? 0;
  const publishedCount = stats?.myResourcesCount ?? 0;

  const feedItems = feed?.items ?? [];
  const unreadCount = feedItems.filter((item) => item.hasUnreadForMentor).length;

  return (
    <Page>
      <PageHeader
        title={t("dashboardTitle")}
        description={t("dashboardDescription")}
      />

      {dashboardError ? (
        <Alert variant="destructive" data-testid="mentor-dashboard-error">
          <AlertTitle>{t("dashboardLoadErrorTitle")}</AlertTitle>
          <AlertDescription>{dashboardError}</AlertDescription>
        </Alert>
      ) : null}

      {dashboard ? (
        <>
          <Panel
            title={t("helpQueueTitle")}
            status={helpCount > 0 ? t("waitingCount", { count: helpCount }) : undefined}
            data-testid="mentor-help-queue-panel"
            empty={dashboard.helpMentorQueue.length === 0 ? t("helpQueueEmpty") : undefined}
          >
            <Rows bare>
              {dashboard.helpMentorQueue.map((item) => (
                <li key={item.id}>
                  <HelpQueueRow
                    item={item}
                    locale={locale}
                    helpCta={t("helpQueueHelpCta")}
                  />
                </li>
              ))}
            </Rows>
          </Panel>

          <Panel
            title={t("pendingTitle")}
            status={pendingCount > 0 ? t("waitingCount", { count: pendingCount }) : undefined}
            data-testid="mentor-pending-panel"
            empty={dashboard.pendingResources.length === 0 ? t("pendingEmpty") : undefined}
          >
            <Rows bare>
              {dashboard.pendingResources.map((resource) => (
                <li key={resource.id}>
                  <PendingResourceRow resource={resource} locale={locale} />
                </li>
              ))}
            </Rows>
          </Panel>

          <Panel
            title={t("myResourcesTitle")}
            status={publishedCount > 0 ? t("publishedCount", { count: publishedCount }) : undefined}
            empty={dashboard.myResources.length === 0 ? t("myResourcesEmpty") : undefined}
          >
            <Rows bare data-testid="mentor-my-resources-list">
              {dashboard.myResources.map((resource) => (
                <li key={resource.id}>
                  <ResourceCard resource={resource} locale={locale} />
                </li>
              ))}
            </Rows>
          </Panel>
        </>
      ) : null}

      <Panel
        title={t("feedSectionTitle")}
        description={
          unreadCount > 0
            ? t("unreadSummary", { count: unreadCount })
            : t("feedSectionDescription")
        }
      >
        {feedError ? (
          <div className="px-(--gutter) py-5">
            <Alert variant="destructive" data-testid="mentor-feed-error">
              <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
              <AlertDescription>{feedError}</AlertDescription>
            </Alert>
          </div>
        ) : null}

        {feedItems.length === 0 && !feedError ? (
          <PanelNote data-testid="mentor-feed-empty">{t("emptyDescription")}</PanelNote>
        ) : null}

        {feedItems.length > 0 ? (
          <Rows bare data-testid="mentor-feed-list">
            {feedItems.map((item) => (
              <li key={item.id}>
                <Row
                  as="article"
                  node={<Node />}
                  status={
                    item.hasUnreadForMentor ? (
                      <Badge data-testid="mentor-notification-badge">
                        {t("newResponseBadge")}
                      </Badge>
                    ) : undefined
                  }
                  head={
                    <RowTitle as="h3">
                      <Link href={`/requests/${item.id}`}>{typesetTitle(item.title)}</Link>
                    </RowTitle>
                  }
                  footer={
                    <RowFooter
                      meta={
                        <>
                          {readableAuthor(item) ? (
                            <span>{tCommon("author", { authorId: readableAuthor(item)! })}</span>
                          ) : null}
                          <span>{formatShortDateTime(item.createdAt, locale)}</span>
                          {item.responseCount > 0 ? (
                            <span>
                              {t("responseCount", { count: item.responseCount })}
                              {item.lastResponseAt ?
                                t("lastResponse", {
                                  date: formatShortDateTime(item.lastResponseAt, locale),
                                })
                              : null}
                            </span>
                          ) : (
                            <span>{t("noResponses")}</span>
                          )}
                        </>
                      }
                    />
                  }
                >
                  {item.tags && item.tags.length > 0 ? (
                    <RowMeta className="mt-1">
                      {item.tags.map((tag) => (
                        <span key={tag}>#{tag}</span>
                      ))}
                    </RowMeta>
                  ) : null}
                </Row>
              </li>
            ))}
          </Rows>
        ) : null}
      </Panel>

      <div>
        <Button variant="outline" asChild>
          <Link href="/">{tFeed("backToFeed")}</Link>
        </Button>
      </div>
    </Page>
  );
}
