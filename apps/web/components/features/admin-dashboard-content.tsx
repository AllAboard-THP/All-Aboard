import type { AdminDashboardResponse } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Panel, PanelNote } from "@allaboard/ui/components/panel";
import { Row, Rows, RowTitle } from "@allaboard/ui/components/rows";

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
          testId: "admin-stat-subject-requests",
          linkTestId: "admin-quick-subject-requests",
          href: "/admin/subject-requests" as const,
          label: t("statsSubjectRequests"),
          count: stats.pendingSubjectRequests,
        },
        {
          testId: "admin-stat-pending-resources",
          label: t("statsPendingResources"),
          count: stats.pendingResources,
        },
      ]
    : [];

  return (
    <AdminPageShell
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

      {stats ? (
        <Panel title={t("waitingTitle")} data-testid="admin-stats-grid">
          <Rows bare>
            {queues.map((queue) => (
              <li key={queue.testId}>
                <Row
                  className="py-4"
                  data-testid={queue.testId}
                  head={
                    <RowTitle as="h3">
                      {queue.href ? (
                        <Link href={queue.href} data-testid={queue.linkTestId}>
                          {queue.label}
                        </Link>
                      ) : (
                        queue.label
                      )}
                    </RowTitle>
                  }
                  status={
                    queue.count > 0 ?
                      // The number is the reason to open the page.
                      <span>
                        {t.rich("waitingQueue", {
                          count: queue.count,
                          n: (chunks) => (
                            <span className="text-[1.3rem] leading-none font-[560] tabular-nums">
                              {chunks}
                            </span>
                          ),
                        })}
                      </span>
                    : <span className="text-muted-foreground">
                        {t("waitingCount", { count: 0 })}
                      </span>
                  }
                />
              </li>
            ))}
          </Rows>
        </Panel>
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
    </AdminPageShell>
  );
}
