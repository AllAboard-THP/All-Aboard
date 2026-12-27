import type { AdminProjectReport } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Alert, AlertDescription, AlertTitle } from "@allaboard/ui/components/alert";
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

import { AdminPageShell } from "@/components/features/admin-page-shell";
import { AdminProjectReportActions } from "@/components/features/admin-project-report-actions";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { DEMO_LINK_REL } from "@/lib/demo-link";
import { formatDateTime } from "@/lib/format-datetime";
import { coverSrc } from "@/lib/project-cover";

const FILTERS = ["open", "resolved", "dismissed", "all"] as const;

const REPORT_BADGE = { open: "info", resolved: "default", dismissed: "outline" } as const;

type Props = {
  status: (typeof FILTERS)[number];
  reports: AdminProjectReport[] | null;
  error: string | null;
};

/** `/admin/project-reports` (projects.md, slice 12), same shape as the chat reports. */
export async function AdminProjectReportsContent({ status, reports, error }: Props) {
  const t = await getTranslations("admin.projectReports");
  const tAdmin = await getTranslations("admin");
  const locale = (await getLocale()) as AppLocale;

  return (
    <AdminPageShell
      testId="admin-project-reports-page"
      title={t("title")}
      description={t("description")}
    >
      <ChoiceRow as="nav" aria-label={t("filterAria")} className="gap-x-6">
        {FILTERS.map((filter) => (
          <Button key={filter} variant="choiceText" size="sm" asChild>
            <Link
              href={`/admin/project-reports?status=${filter}`}
              aria-current={filter === status ? "page" : undefined}
              data-testid={`admin-project-reports-filter-${filter}`}
            >
              {t(`filter.${filter}`)}
            </Link>
          </Button>
        ))}
      </ChoiceRow>

      {error ?
        <Alert variant="destructive" data-testid="admin-project-reports-error">
          <AlertTitle>{tAdmin("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      : null}

      {reports?.length === 0 ?
        <EmptyState data-testid="admin-project-reports-empty" title={t("empty")} />
      : null}

      {reports && reports.length > 0 ?
        <Rows>
          {reports.map((report) => (
            <li key={report.id}>
              <Row
                data-testid="admin-project-report"
                node={<Node on={report.status !== "open"} />}
                head={
                  <RowTitle>
                    {report.project.deleted ?
                      report.project.title
                    : <Link href={`/projects/${report.project.id}`}>{report.project.title}</Link>}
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
                        {report.handledAt ?
                          <span>
                            {report.handledBy ?
                              t("handledBy", {
                                name: report.handledBy.displayName,
                                date: formatDateTime(report.handledAt, locale),
                              })
                            : t("closed", { date: formatDateTime(report.handledAt, locale) })}
                          </span>
                        : null}
                        {report.project.deleted ? <span>{t("projectDeleted")}</span> : null}
                      </>
                    }
                  >
                    <AdminProjectReportActions
                      reportId={report.id}
                      status={report.status}
                      projectDeleted={report.project.deleted}
                      canRemoveCover={report.reported.cover?.current ?? false}
                    />
                  </RowFooter>
                }
              >
                <RowMeta className="mt-1">
                  <b>{t(`reason.${report.reason}`)}</b>
                  <span>
                    {t.rich("reportedBy", {
                      name: report.reporter.displayName,
                      email: () => <span className="break-all">{report.reporter.email}</span>,
                    })}
                  </span>
                  <span>
                    {t.rich("owner", {
                      name: report.project.owner.displayName,
                      email: () => <span className="break-all">{report.project.owner.email}</span>,
                    })}
                  </span>
                  {report.project.repoProof ?
                    <span data-testid="admin-project-report-proof">
                      {t(`proof.${report.project.repoProof.kind}`, {
                        count: report.project.repoProof.commitCount ?? 1,
                      })}
                    </span>
                  : report.reason === "not_theirs" ?
                    <span data-testid="admin-project-report-proof">{t("proof.none")}</span>
                  : null}
                </RowMeta>
                {report.details ?
                  <RowText className="whitespace-pre-wrap">{report.details}</RowText>
                : null}
                <div
                  className="mt-3 flex flex-col gap-1.5 rounded-sm bg-background px-4 py-3"
                  data-testid="admin-project-report-snapshot"
                >
                  <p className="m-0 text-meta text-muted-foreground">{t("whenReported")}</p>
                  {report.reported.cover ?
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element -- our own route */}
                      <img
                        src={coverSrc(report.project.id, report.reported.cover.version)}
                        alt={t("coverAlt")}
                        width={1600}
                        height={900}
                        loading="lazy"
                        className="aspect-video h-auto w-full max-w-md rounded-sm bg-card object-cover"
                        data-testid="admin-project-report-cover"
                      />
                      {report.reported.cover.current || report.project.deleted ? null : (
                        <p className="m-0 text-meta text-muted-foreground">{t("coverReplaced")}</p>
                      )}
                    </>
                  : null}
                  <p className="m-0 text-[0.95rem] leading-relaxed font-[600] break-words text-foreground">
                    {report.reported.title}
                  </p>
                  <p className="m-0 text-sm leading-relaxed break-words text-copy">
                    {report.reported.summary}
                  </p>
                  {report.reported.demoUrl ?
                    <a
                      href={report.reported.demoUrl}
                      target="_blank"
                      rel={DEMO_LINK_REL}
                      className="link w-fit text-sm break-all"
                    >
                      {report.reported.demoUrl}
                    </a>
                  : null}
                  {(report.reported.updates ?? []).map((update) => (
                    <div
                      key={update.createdAt}
                      className="mt-1 border-t border-border pt-2"
                      data-testid="admin-project-report-update"
                    >
                      <p className="m-0 text-meta text-muted-foreground">
                        {t(update.author ? "updateBy" : "update", {
                          name: update.author?.displayName ?? "",
                          date: formatDateTime(update.createdAt, locale),
                        })}
                      </p>
                      <p className="m-0 text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-line text-copy">
                        {update.body}
                      </p>
                    </div>
                  ))}
                </div>
              </Row>
            </li>
          ))}
        </Rows>
      : null}
    </AdminPageShell>
  );
}
