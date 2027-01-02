import type { AdminChatReport } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { ChoiceRow } from "@allaboard/ui/components/choice-row";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import {
  Node,
  Row,
  RowFooter,
  RowMeta,
  Rows,
  RowText,
  RowTitle,
} from "@allaboard/ui/components/rows";

import { AdminChatReportActions } from "@/components/features/admin-chat-report-actions";
import { AdminPageShell } from "@/components/features/admin-page-shell";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/format-datetime";

const FILTERS = ["open", "resolved", "dismissed", "all"] as const;

const REPORT_BADGE = { open: "info", resolved: "default", dismissed: "outline" } as const;

type Props = {
  status: (typeof FILTERS)[number];
  reports: AdminChatReport[] | null;
  error: string | null;
};

function ReportedMessage({
  report,
  t,
  locale,
}: {
  report: AdminChatReport;
  t: Awaited<ReturnType<typeof getTranslations<"admin.chatReports">>>;
  locale: AppLocale;
}) {
  const { message, connectionRequest } = report;
  if (connectionRequest) {
    return (
      <div
        className="mt-3 flex flex-col gap-1.5 rounded-sm bg-background px-4 py-3"
        data-testid="admin-chat-report-request"
      >
        <RowMeta>
          <span>{t("connectionReported")}</span>
          <span>{formatDateTime(connectionRequest.sentAt, locale)}</span>
          {connectionRequest.note && connectionRequest.erasedSince ? <span>{t("noteGone")}</span> : null}
        </RowMeta>
        {connectionRequest.note ?
          <p className="m-0 text-[0.95rem] leading-relaxed break-words whitespace-pre-wrap text-foreground">
            {connectionRequest.note}
          </p>
        : <p className="m-0 text-sm text-muted-foreground">{t("connectionNoNote")}</p>}
      </div>
    );
  }
  if (!message) {
    return <p className="mt-1.5 mb-0 text-sm text-muted-foreground">{t("personReported")}</p>;
  }
  return (
    <div
      className="mt-3 flex flex-col gap-1.5 rounded-sm bg-background px-4 py-3"
      data-testid="admin-chat-report-message"
    >
      <RowMeta>
        <span>{t(`kind.${message.kind}`)}</span>
        <span>{formatDateTime(message.createdAt, locale)}</span>
        {message.deletedSince ? <span>{t("deletedSince")}</span> : null}
      </RowMeta>
      {message.attachment?.mimeType.startsWith("image/") ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed media URL
        <img
          src={message.attachment.url}
          alt={t("kind.image")}
          className="max-h-72 w-auto max-w-md rounded-md object-contain"
        />
      ) : message.attachment?.mimeType === "application/pdf" ? (
        <a
          href={message.attachment.url}
          target="_blank"
          rel="noopener noreferrer"
          className="link w-fit text-sm"
        >
          {t("openPdf")}
        </a>
      ) : message.attachment?.mimeType.startsWith("video/") ? (
        <video
          controls
          preload="metadata"
          src={message.attachment.url}
          className="aspect-video w-full max-w-md rounded-md bg-background object-contain"
        />
      ) : message.attachment ? (
        <audio controls preload="metadata" src={message.attachment.url} className="w-full max-w-md" />
      ) : null}
      {message.body ? (
        <p className="m-0 text-[0.95rem] leading-relaxed whitespace-pre-wrap text-foreground">
          {message.body}
        </p>
      ) : null}
      {!message.body && !message.attachment ? (
        <p className="m-0 text-sm italic text-muted-foreground">{t("mediaReleased")}</p>
      ) : null}
    </div>
  );
}

export async function AdminChatReportsContent({ status, reports, error }: Props) {
  const t = await getTranslations("admin.chatReports");
  const tAdmin = await getTranslations("admin");
  const locale = (await getLocale()) as AppLocale;
  const items = reports ?? [];

  return (
    <AdminPageShell
      testId="admin-chat-reports-page"
      title={t("title")}
      description={t("description")}
    >
      <ChoiceRow as="nav" aria-label={t("filterAria")} className="gap-x-6">
        {FILTERS.map((filter) => (
          <Button key={filter} variant="choiceText" size="sm" asChild>
            <Link
              href={`/admin/chat-reports?status=${filter}`}
              aria-current={filter === status ? "page" : undefined}
              data-testid={`admin-chat-reports-filter-${filter}`}
            >
              {t(`filter.${filter}`)}
            </Link>
          </Button>
        ))}
      </ChoiceRow>

      {error ? (
        <Alert variant="destructive" data-testid="admin-chat-reports-error">
          <AlertTitle>{tAdmin("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {reports && items.length === 0 ? (
        <EmptyState data-testid="admin-chat-reports-empty" title={t("empty")} />
      ) : null}

      {items.length > 0 ? (
        <Rows>
          {items.map((report) => (
            <li key={report.id}>
              <Row
                data-testid="admin-chat-report"
                node={<Node on={report.status !== "open"} />}
                head={
                  <RowTitle>
                    {t.rich("who", {
                      reporter: report.reporter.displayName,
                      reported: report.reportedUser.displayName,
                      strong: (chunks) => chunks,
                    })}
                  </RowTitle>
                }
                status={
                  <Badge variant={REPORT_BADGE[report.status]}>{t(`status.${report.status}`)}</Badge>
                }
                footer={
                  <RowFooter
                    meta={
                      <>
                        <span>{formatDateTime(report.createdAt, locale)}</span>
                        {report.handledBy && report.handledAt ? (
                          <span>
                            {t("handledBy", {
                              name: report.handledBy.displayName,
                              date: formatDateTime(report.handledAt, locale),
                            })}
                          </span>
                        ) : null}
                      </>
                    }
                  >
                    <AdminChatReportActions
                      reportId={report.id}
                      status={report.status}
                      canDelete={
                        report.message?.id && !report.message.deletedSince ? "message"
                        : report.connectionRequest?.note && !report.connectionRequest.erasedSince ?
                          "note"
                        : undefined
                      }
                    />
                  </RowFooter>
                }
              >
                <RowMeta className="mt-1">
                  <b>{t(`reason.${report.reason}`)}</b>
                  <span>
                    {report.reporter.email} → {report.reportedUser.email}
                  </span>
                </RowMeta>
                {report.details ? <RowText>{report.details}</RowText> : null}
                <ReportedMessage report={report} t={t} locale={locale} />
              </Row>
            </li>
          ))}
        </Rows>
      ) : null}
    </AdminPageShell>
  );
}
