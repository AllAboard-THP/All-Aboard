import { cookies } from "next/headers";

import { AdminProjectReportsContent } from "@/components/features/admin-project-reports-content";
import { fetchAdminProjectReports } from "@/lib/api-server";
import { initPageLocale } from "@/lib/init-page-locale";

export const dynamic = "force-dynamic";

const STATUSES = ["open", "resolved", "dismissed", "all"] as const;
type StatusFilter = (typeof STATUSES)[number];

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string }>;
};

/** Project reports for admins (projects.md, slice 12). */
export default async function AdminProjectReportsPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  initPageLocale(locale);
  const { status: rawStatus } = await searchParams;
  const status: StatusFilter = STATUSES.find((one) => one === rawStatus) ?? "open";

  const token = (await cookies()).get("access_token")?.value;
  const result = token
    ? await fetchAdminProjectReports(token, status)
    : ({ ok: false as const, error: "unauthorized" });

  return (
    <AdminProjectReportsContent
      status={status}
      reports={result.ok ? result.data.items : null}
      error={result.ok ? null : result.error}
    />
  );
}
