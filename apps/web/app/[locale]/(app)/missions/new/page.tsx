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
  const { from: fromParam } = await searchParams;
  const from = typeof fromParam === "string" && fromParam ? fromParam : null;
  const locale = await getLocale();
  const token = (await cookies()).get("access_token")?.value;
  // The mission to copy comes back with the member after they sign in.
  const returnTo = from ? `/missions/new?from=${encodeURIComponent(from)}` : "/missions/new";
  const login = `/login?returnTo=${encodeURIComponent(returnTo)}`;
  if (!token) {
    redirect({ href: login, locale });
  }
  const [me, skills, source] = await Promise.all([
    fetchAuthMe(token!),
    fetchSkills(),
    from ? fetchMission(from, token!) : null,
  ]);
  if (!me.ok && me.status === 401) {
    redirect({ href: login, locale });
  }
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
