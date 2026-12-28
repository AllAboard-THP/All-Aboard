import type { AdminDashboardResponse } from "@allaboard/types";
import { ArrowRightIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { PageColumns } from "@allaboard/ui/components/page-header";
import { Panel, PanelNote } from "@allaboard/ui/components/panel";
import { Row, Rows, RowTitle } from "@allaboard/ui/components/rows";
import { cn } from "@allaboard/ui/lib/utils";

import { AdminPageShell } from "@/components/features/admin-page-shell";
import { PostCard } from "@/components/features/post-card";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { getPostCardLabels } from "@/lib/post-card-labels";

type Props = {
  dashboard: AdminDashboardResponse | null;
  error: string | null;
};

export async function AdminDashboardContent({ dashboard, error }: Props) {
  const t = await getTranslations("admin");
  const locale = (await getLocale()) as AppLocale;
  const postCardLabels = await getPostCardLabels(locale);
  const stats = dashboard?.stats;

  const queues =
    stats ?
      [
        {
          testId: "admin-stat-flagged",
          linkTestId: "admin-quick-moderation",
          href: "/admin/moderation" as const,
          label: t("statsFlagged"),
          count: stats.flaggedCount,
        },
        {
          testId: "admin-stat-project-reports",
          linkTestId: "admin-quick-project-reports",
          href: "/admin/project-reports" as const,
          label: t("statsProjectReports"),
          count: stats.openProjectReports,
        },
        {
          testId: "admin-stat-subject-requests",
          linkTestId: "admin-quick-subject-requests",
          href: "/admin/subject-requests" as const,
          label: t("statsSubjectRequests"),
          count: stats.pendingSubjectRequests,
        },
        {
          testId: "admin-stat-pending-resources",
          linkTestId: "admin-quick-pending-resources",
          href: "/mentor" as const,
          label: t("statsPendingResources"),
          count: stats.pendingResources,
        },
      ]
    : [];

  return (
    <AdminPageShell
      width="aside"
      testId="admin-dashboard-page"
      title={t("dashboardTitle")}
      description={
        stats
          ? t.rich("dashboardSummary", {
              users: stats.totalUsers,
              requests: stats.totalHelpRequests,
              u: (chunks) => <span data-testid="admin-stat-users">{chunks}</span>,
              r: (chunks) => <span data-testid="admin-stat-help-requests">{chunks}</span>,
            })
          : t("dashboardDescription")
      }
    >
      {error ? (
        <Alert variant="destructive" data-testid="admin-dashboard-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <PageColumns>
        {stats ? (
          <aside aria-label={t("waitingTitle")}>
            <Panel
              title={t("waitingTitle")}
              className="[--gutter:1.25rem]"
              data-testid="admin-stats-grid"
            >
              <Rows bare>
                {queues.map((queue) => (
                  <li key={queue.testId}>
                    <Row
                      className="group relative items-center py-4 transition-colors duration-300 hover:bg-accent"
                      data-testid={queue.testId}
                      head={
                        <RowTitle as="h3" className="text-base">
                          <Link
                            href={queue.href}
                            className="after:absolute after:inset-0"
                            data-testid={queue.linkTestId}
                          >
                            {queue.label}
                          </Link>
                        </RowTitle>
                      }
                      status={
                        <>
                          <span
                            className={cn(
                              "text-[1.2rem] leading-none font-[560] tabular-nums",
                              queue.count === 0 && "text-muted-foreground",
                            )}
                            aria-hidden
                          >
                            {queue.count}
                          </span>
                          <span className="sr-only">{t("waitingCount", { count: queue.count })}</span>
                          <ArrowRightIcon className="size-4 self-center text-arrival-soft" aria-hidden />
                        </>
                      }
                    />
                  </li>
                ))}
              </Rows>
            </Panel>
          </aside>
        ) : null}

        {dashboard ? (
          <Panel title={t("recentRequestsTitle")} data-testid="admin-recent-requests">
            {dashboard.recentHelpRequests.length > 0 ? (
              <Rows bare>
                {dashboard.recentHelpRequests.map((item) => (
                  <li key={item.id} data-testid="admin-recent-request-row">
                    <PostCard item={item} labels={postCardLabels} />
                  </li>
                ))}
              </Rows>
            ) : (
              <PanelNote>{t("recentRequestsEmpty")}</PanelNote>
            )}
          </Panel>
        ) : null}
      </PageColumns>
    </AdminPageShell>
  );
}
