import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

import { DashboardProjects } from "@/components/features/dashboard-projects";
import { redirect } from "@/i18n/navigation";
import {
  fetchAuthMe,
  fetchMyProjectApplications,
  fetchProjectInvitations,
  fetchUserProjects,
} from "@/lib/api-server";

export const dynamic = "force-dynamic";

/** Dashboard: invitations, the viewer's projects, and the way to add one. */
export default async function DashboardProjectsPage() {
  const locale = await getLocale();
  const token = (await cookies()).get("access_token")?.value;
  if (!token) {
    redirect({ href: "/login?returnTo=%2Fdashboard%2Fprojects", locale });
  }
  const me = await fetchAuthMe(token!);
  const userId = me.ok ? me.data.userId : null;
  if (!userId) {
    redirect({ href: "/login?returnTo=%2Fdashboard%2Fprojects", locale });
  }
  const [projects, invitations, applications] = await Promise.all([
    fetchUserProjects(userId!, token!),
    fetchProjectInvitations(token!),
    fetchMyProjectApplications(token!),
  ]);
  return (
    <DashboardProjects
      userId={userId!}
      items={projects.ok ? projects.data.items : null}
      invitations={invitations.ok ? invitations.data.items : []}
      applications={applications.ok ? applications.data.items : []}
    />
  );
}
