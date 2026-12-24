import type {
  ResourceDetailResponse,
  ResourceVotesResponse,
} from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { Card, CardContent } from "@allaboard/ui/components/card";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { SubjectTag } from "@allaboard/ui/components/subject";
import { MemberText } from "@allaboard/ui/patterns/member-text";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { authorLine } from "@/components/features/author-profile-link";
import { ResourceOwnerActions } from "@/components/features/resource-owner-actions";
import { ResourceVotePanel } from "@/components/features/resource-vote-panel";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/format-datetime";

type Props = {
  detail: ResourceDetailResponse | null;
  detailError: string | null;
  notFound: boolean;
  /** Community votes; null hides the panel (not published, or failed to load). */
  votes?: ResourceVotesResponse | null;
};

export async function ResourceDetailContent({
  detail,
  detailError,
  notFound,
  votes,
}: Props) {
  const t = await getTranslations("resources");
  const tCommon = await getTranslations("common");
  const tDetail = await getTranslations("helpRequest");
  const locale = (await getLocale()) as AppLocale;

  const backLink = (
    <Link href="/resources">
      {t("backToList")}
    </Link>
  );

  if (notFound) {
    return (
      <Page>
        <EmptyState
          data-testid="resource-not-found"
          title={t("notFoundTitle")}
          description={t("notFoundDescription")}
          action={
            <Link href="/resources" className="link">
              {t("backToList")}
            </Link>
          }
        />
      </Page>
    );
  }

  if (detailError || !detail) {
    return (
      <Page>
        <Alert variant="destructive" data-testid="resource-load-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>
            {detailError ?? tCommon("unknownError")}
          </AlertDescription>
        </Alert>
        <div>{backLink}</div>
      </Page>
    );
  }

  const { item } = detail;

  return (
    <Page>
      <PageHeader
        back={backLink}
        title={typesetTitle(item.title)}
        status={
          item.status === "pending" ? <Badge variant="info">{t("statusPending")}</Badge>
          : item.status === "rejected" ?
            <Badge variant="destructive">{t("statusRejected")}</Badge>
          : undefined
        }
        meta={
          <>
            {item.subject ? <SubjectTag name={item.subject.name} className="text-sm" /> : null}
            <Link
              href={`/users/${item.authorId}`}
              className="transition-colors duration-300 hover:text-primary"
            >
              {authorLine(item, tCommon)}
            </Link>
            <span>{formatDateTime(item.createdAt, locale)}</span>
            {item.tags?.length ? <span>{item.tags.map((tag) => `#${tag}`).join(" ")}</span> : null}
          </>
        }
        actions={
          <ResourceOwnerActions resourceId={item.id} authorId={item.authorId} />
        }
      />

      <Card>
        <CardContent>
          <div data-testid="resource-body">
            <MemberText text={item.body} copyLabel={tDetail("copyCode")} />
          </div>
        </CardContent>
      </Card>

      {votes ? <ResourceVotePanel resourceId={item.id} initial={votes} /> : null}
    </Page>
  );
}
