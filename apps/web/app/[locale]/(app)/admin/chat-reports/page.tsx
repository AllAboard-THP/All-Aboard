import { cookies } from "next/headers";

import { AdminChatReportsContent } from "@/components/features/admin-chat-reports-content";
import { fetchAdminChatReports } from "@/lib/api-server";
import { initPageLocale } from "@/lib/init-page-locale";

export const dynamic = "force-dynamic";

const STATUSES = ["open", "resolved", "dismissed", "all"] as const;
type StatusFilter = (typeof STATUSES)[number];

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string }>;
};

/** #241 — chat reports for admins. */
export default async function AdminChatReportsPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  initPageLocale(locale);
  const { status: rawStatus } = await searchParams;
  const status: StatusFilter = STATUSES.includes(rawStatus as StatusFilter)
    ? (rawStatus as StatusFilter)
    : "open";

  const token = (await cookies()).get("access_token")?.value;
  const result = token
    ? await fetchAdminChatReports(token, status)
    : ({ ok: false as const, error: "unauthorized" });

  return (
    <AdminChatReportsContent
      status={status}
      reports={result.ok ? result.data.items : null}
      error={result.ok ? null : result.error}
    />
  );
}
