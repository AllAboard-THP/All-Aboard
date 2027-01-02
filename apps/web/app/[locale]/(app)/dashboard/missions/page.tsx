import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

import { MissionBoard } from "@/components/features/mission-board";
import { redirect } from "@/i18n/navigation";
import {
  fetchAuthMe,
  fetchMyMissionApplications,
  fetchMyMissionInvitations,
  fetchMyMissions,
} from "@/lib/api-server";
import { canPostMissions } from "@/lib/mission-roles";

export const dynamic = "force-dynamic";

/** Dashboard board: missions the viewer posted, and their own applications. */
export default async function DashboardMissionsPage() {
  const token = (await cookies()).get("access_token")?.value;
  if (!token) {
    const locale = await getLocale();
    redirect({ href: "/login?returnTo=%2Fdashboard%2Fmissions", locale });
  }
  const [me, authored, applications, invitations] = await Promise.all([
    fetchAuthMe(token!),
    fetchMyMissions(token!),
    fetchMyMissionApplications(token!),
    fetchMyMissionInvitations(token!),
  ]);
  return (
    <MissionBoard
      authored={authored.ok ? authored.data.items : null}
      answers={authored.ok ? authored.data.answers : undefined}
      applications={applications.ok ? applications.data.items : null}
      invitations={invitations.ok ? invitations.data.items : []}
      canPost={me.ok ? canPostMissions(me.data.role) : null}
    />
  );
}
