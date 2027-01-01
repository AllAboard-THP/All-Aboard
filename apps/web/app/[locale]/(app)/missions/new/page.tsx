import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

import { MissionFormPage } from "@/components/features/mission-form-page";
import { redirect } from "@/i18n/navigation";
import { fetchAuthMe, fetchMission, fetchSkills } from "@/lib/api-server";
import { canPostMissions } from "@/lib/mission-roles";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Mentors and admins only: anyone else goes back to the list, which says why.
 * `?from=<id>` fills the form with one of their own missions (missions.md, slice 11).
 */
export default async function NewMissionPage({ searchParams }: Props) {
  const { from } = await searchParams;
  const locale = await getLocale();
  const token = (await cookies()).get("access_token")?.value;
  if (!token) {
    redirect({ href: "/login?returnTo=%2Fmissions%2Fnew", locale });
  }
  const [me, skills, source] = await Promise.all([
    fetchAuthMe(token!),
    fetchSkills(),
    typeof from === "string" ? fetchMission(from, token!) : null,
  ]);
  if (!me.ok || !canPostMissions(me.data.role)) {
    redirect({ href: "/missions", locale });
  }
  const mission = source?.ok ? source.data.item : null;
  // Someone else's, or hidden by moderation: an empty form.
  const own = mission && me.ok && mission.author.id === me.data.userId && !mission.hidden;
  return (
    <MissionFormPage
      skills={skills.ok ? skills.data.items : []}
      copyOf={own ? mission : undefined}
    />
  );
}
