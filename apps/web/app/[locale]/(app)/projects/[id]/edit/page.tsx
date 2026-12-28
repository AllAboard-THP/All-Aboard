import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";

import { ProjectFormPage } from "@/components/features/project-form-page";
import { redirect } from "@/i18n/navigation";
import { canSuggestProject, fetchAuthMe, fetchProject, fetchSkills } from "@/lib/api-server";
import { isCoverError } from "@/lib/project-cover";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  /** `cover`: why the picture sent with a new project was refused. */
  searchParams: Promise<{ cover?: string }>;
};

/** Owner only. */
export default async function EditProjectPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { cover } = await searchParams;
  const locale = await getLocale();
  const token = (await cookies()).get("access_token")?.value;
  if (!token) {
    redirect({ href: `/login?returnTo=${encodeURIComponent(`/projects/${id}/edit`)}`, locale });
  }
  const [result, me, skills, canSuggest] = await Promise.all([
    fetchProject(id, token!),
    fetchAuthMe(token!),
    fetchSkills(),
    canSuggestProject(token!),
  ]);
  if (!result.ok) notFound();
  const project = result.data.item;
  const viewerId = me.ok ? me.data.userId : null;
  if (project.owner.id !== viewerId) {
    redirect({ href: `/projects/${id}`, locale });
  }
  return (
    <ProjectFormPage
      // From the new project page: start over with what was saved.
      key={project.id}
      skills={skills.ok ? skills.data.items : []}
      initial={project}
      coverError={isCoverError(cover) ? cover : undefined}
      canSuggest={canSuggest}
    />
  );
}
