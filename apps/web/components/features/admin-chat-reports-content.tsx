import type { AdminChatReport } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { Card, CardContent, CardDescription } from "@allaboard/ui/components/card";
import { cn } from "@allaboard/ui/lib/utils";

import { AdminChatReportActions } from "@/components/features/admin-chat-report-actions";
import { AdminPageShell } from "@/components/features/admin-page-shell";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/format-datetime";

const FILTERS = ["open", "resolved", "dismissed", "all"] as const;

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
  const message = report.message;
  if (!message) {
    return <p className="m-0 text-sm text-muted-foreground">{t("personReported")}</p>;
  }
  return (
    <div
      className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3"
      data-testid="admin-chat-report-message"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{t(`kind.${message.kind}`)}</span>
        <span>·</span>
        <span>{formatDateTime(message.createdAt, locale)}</span>
        {message.deletedSince ? (
          <Badge variant="outline">{t("deletedSince")}</Badge>
        ) : null}
      </div>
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
          className="text-sm text-primary underline"
        >
          {t("openPdf")}
        </a>
      ) : message.attachment?.mimeType.startsWith("video/") ? (
        <video
          controls
          preload="metadata"
          src={message.attachment.url}
          className="aspect-video w-full max-w-md rounded-md bg-black object-contain"
        />
      ) : message.attachment ? (
        <audio controls preload="metadata" src={message.attachment.url} className="w-full max-w-md" />
      ) : null}
      {message.body ? <p className="m-0 whitespace-pre-wrap text-sm">{message.body}</p> : null}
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
    <AdminPageShell testId="admin-chat-reports-page">
      <header className="mb-6">
        <h1 className="mb-2 text-3xl font-semibold">{t("title")}</h1>
        <p className="m-0 text-muted-foreground">{t("description")}</p>
      </header>

      <nav aria-label={t("filterAria")} className="mb-6 flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <Button
            key={filter}
            variant="ghost"
            size="sm"
            asChild
            className={cn(filter === status && "bg-accent text-accent-foreground")}
          >
            <Link
              href={`/admin/chat-reports?status=${filter}`}
              aria-current={filter === status ? "page" : undefined}
              data-testid={`admin-chat-reports-filter-${filter}`}
            >
              {t(`filter.${filter}`)}
            </Link>
          </Button>
        ))}
      </nav>

      {error ? (
        <Alert variant="destructive" className="mb-6" data-testid="admin-chat-reports-error">
          <AlertTitle>{tAdmin("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {reports && items.length === 0 ? (
        <Card>
          <CardContent>
            <CardDescription data-testid="admin-chat-reports-empty">{t("empty")}</CardDescription>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-col gap-4">
        {items.map((report) => (
          <Card key={report.id} data-testid="admin-chat-report">
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={report.status === "open" ? "destructive" : "secondary"}>
                  {t(`status.${report.status}`)}
                </Badge>
                <Badge variant="outline">{t(`reason.${report.reason}`)}</Badge>
                <span className="ml-auto text-xs text-muted-foreground">
                  {formatDateTime(report.createdAt, locale)}
                </span>
              </div>
              <p className="m-0 text-sm">
                {t.rich("who", {
                  reporter: report.reporter.displayName,
                  reported: report.reportedUser.displayName,
                  strong: (chunks) => <strong>{chunks}</strong>,
                })}
                <span className="block text-xs text-muted-foreground">
                  {report.reporter.email} → {report.reportedUser.email}
                </span>
              </p>
              {report.details ? (
                <blockquote className="m-0 border-l-2 border-border pl-3 text-sm text-muted-foreground">
                  {report.details}
                </blockquote>
              ) : null}
              <ReportedMessage report={report} t={t} locale={locale} />
              {report.handledBy && report.handledAt ? (
                <p className="m-0 text-xs text-muted-foreground">
                  {t("handledBy", {
                    name: report.handledBy.displayName,
                    date: formatDateTime(report.handledAt, locale),
                  })}
                </p>
              ) : null}
              <AdminChatReportActions
                reportId={report.id}
                status={report.status}
                canDeleteMessage={Boolean(report.message?.id && !report.message.deletedSince)}
              />
            </CardContent>
          </Card>
        ))}
      </div>
    </AdminPageShell>
  );
}
