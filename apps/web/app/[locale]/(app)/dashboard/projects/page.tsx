import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

import { DashboardProjects } from "@/components/features/dashboard-projects";
import { redirect } from "@/i18n/navigation";
import { fetchAuthMe, fetchUserProjects } from "@/lib/api-server";

export const dynamic = "force-dynamic";

/** Dashboard: the viewer's own projects, and the way to add one. */
export default async function DashboardProjectsPage() {
  const locale = await getLocale();
  const token = (await cookies()).get("access_token")?.value;
  if (!token) {
    redirect({ href: "/login?returnTo=%2Fdashboard%2Fprojects", locale });
  }
  const me = await fetchAuthMe(token!);
  const userId = me.ok ? (me.data.id ?? me.data.userId) : null;
  if (!userId) {
    redirect({ href: "/login?returnTo=%2Fdashboard%2Fprojects", locale });
  }
  const projects = await fetchUserProjects(userId!);
  return (
    <DashboardProjects userId={userId!} items={projects.ok ? projects.data.items : null} />
  );
}
