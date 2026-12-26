import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";

import { ProjectTeamContent } from "@/components/features/project-team-content";
import { redirect } from "@/i18n/navigation";
import {
  fetchAuthMe,
  fetchConversations,
  fetchProject,
  fetchProjectSpots,
  fetchProjectTeam,
  fetchSkills,
} from "@/lib/api-server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/** Team of a project: owner, or admin to moderate (projects.md, slice 9). */
export default async function ProjectTeamPage({ params }: Props) {
  const { id } = await params;
  const locale = await getLocale();
  const token = (await cookies()).get("access_token")?.value;
  if (!token) {
    redirect({ href: `/login?returnTo=${encodeURIComponent(`/projects/${id}/team`)}`, locale });
  }
  const [result, team, me] = await Promise.all([
    fetchProject(id, token!),
    fetchProjectTeam(id, token!),
    fetchAuthMe(token!),
  ]);
  if (!result.ok) notFound();
  if (!team.ok) {
    if (team.status === 403) redirect({ href: `/projects/${id}`, locale });
    throw new Error(team.error);
  }
  const project = result.data.item;
  const isOwner = me.ok && project.owner.id === me.data.userId;
  const [conversations, spots, skills] =
    isOwner ?
      await Promise.all([fetchConversations(token!), fetchProjectSpots(id, token!), fetchSkills()])
    : [];
  return (
    <ProjectTeamContent
      project={project}
      team={team.data}
      conversations={conversations?.ok ? conversations.data.items : []}
      isOwner={isOwner}
      spots={spots?.ok ? spots.data.items : null}
      skills={skills?.ok ? skills.data.items : []}
    />
  );
}
