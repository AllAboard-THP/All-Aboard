import type { HelpRequestDetailResponse } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { RowMeta } from "@allaboard/ui/components/rows";
import { SubjectTag } from "@allaboard/ui/components/subject";
import { MemberText } from "@allaboard/ui/patterns/member-text";
import { PostCardCodeBlock } from "@allaboard/ui/patterns/post-card";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { HelpRequestDetailClient } from "@/components/features/help-request-detail-client";
import { HelpRequestAiSummary } from "@/components/features/help-request-ai-summary";
import { AuthorName } from "@/components/features/author-profile-link";
import { HelpRequestOwnerActions } from "@/components/features/help-request-owner-actions";
import { PostSocialActions } from "@/components/features/post-social-actions";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/format-datetime";
import { REPLY_ANCHOR } from "@/lib/reply-anchor";

type Props = {
  id: string;
  detail: HelpRequestDetailResponse | null;
  detailError: string | null;
  notFound: boolean;
};

export async function HelpRequestDetailContent({
  id,
  detail,
  detailError,
  notFound,
}: Props) {
  const t = await getTranslations("helpRequest");
  const tFeed = await getTranslations("feed");
  const tCommon = await getTranslations("common");
  const tForm = await getTranslations("helpForm");
  const locale = (await getLocale()) as AppLocale;

  const backLink = (
    <Link href="/feed">
      {tFeed("backToFeed")}
    </Link>
  );

  if (notFound) {
    return (
      <Page>
        <EmptyState
          data-testid="help-request-not-found"
          title={t("notFoundTitle")}
          description={t("notFoundDescription")}
          action={
            <Link href="/feed" className="link">
              {tFeed("backToFeed")}
            </Link>
          }
        />
      </Page>
    );
  }

  if (detailError || !detail) {
    return (
      <Page>
        <Alert variant="destructive" data-testid="help-request-error">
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
  const hasBody = Boolean(item.body?.trim());
  const hasCode = Boolean(item.codeSnippet?.trim());
  const state =
    item.status === "resolved" ? t("statusResolved")
    : (detail.responses?.length ?? 0) > 0 ? t("statusInDiscussion")
    : null;

  return (
    <Page>
      <PageHeader
        back={backLink}
        title={typesetTitle(item.title)}
        status={
          item.urgent || state ? (
            <>
              {item.urgent ? <Badge variant="destructive">{tForm("urgent")}</Badge> : null}
              {state ? <Badge>{state}</Badge> : null}
            </>
          ) : undefined
        }
        meta={
          <>
            <span>
              <span>{tCommon("authorLabel")}</span> <AuthorName item={item} />
            </span>
            <span>{formatDateTime(item.createdAt, locale)}</span>
            {item.educationLevel ? <span>{item.educationLevel}</span> : null}
            {item.project ? (
              <span data-testid="help-request-project">
                <Link href={`/projects/${item.project.id}`} className="stat-link">
                  {t("forProject", { title: item.project.title })}
                </Link>
              </span>
            ) : null}
          </>
        }
        actions={
          item.status === "resolved" ? undefined : (
            <Button asChild>
              <a href={`#${REPLY_ANCHOR}`}>{t("replySection")}</a>
            </Button>
          )
        }
      />

      {/* The question, set as the discussion panel of the landing. */}
      <div className="offset-frame">
        <article className="surface-card surface-card--raised flex flex-col gap-4 p-(--gutter)">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 className="text-label m-0 text-muted-foreground">{t("questionLabel")}</h2>
            {item.subject ? (
              <SubjectTag name={item.subject.name} className="text-primary" />
            ) : null}
          </div>

          {hasBody ? (
            <section data-testid="help-request-body">
              <MemberText text={item.body ?? ""} copyLabel={t("copyCode")} />
            </section>
          ) : null}

          {hasCode ? (
            <section data-testid="help-request-code">
              <PostCardCodeBlock
                language={item.codeLanguage ?? "plaintext"}
                snippet={item.codeSnippet!}
                copyLabel={t("copyCode")}
              />
            </section>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-border pt-4">
            <RowMeta>
              {item.tags?.map((tag) => (
                <span key={tag}>#{tag}</span>
              ))}
            </RowMeta>
            <PostSocialActions
              helpRequestId={id}
              initialLikesCount={item.likesCount ?? 0}
              loginReturnPath={`/requests/${id}`}
            />
          </div>
        </article>
      </div>

      <HelpRequestOwnerActions
        requestId={id}
        authorId={item.authorId}
        status={item.status}
        mentorHelpRequested={item.mentorHelpRequested}
      />

      <HelpRequestAiSummary
        requestId={id}
        status={item.status}
        initialAiSummary={item.aiSummary}
      />

      <HelpRequestDetailClient initialDetail={detail} requestId={id} />
    </Page>
  );
}
