import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";

import { ProjectFormPage } from "@/components/features/project-form-page";
import { redirect } from "@/i18n/navigation";
import { fetchAuthMe, fetchProject, fetchSkills } from "@/lib/api-server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/** Owner only. */
export default async function EditProjectPage({ params }: Props) {
  const { id } = await params;
  const locale = await getLocale();
  const token = (await cookies()).get("access_token")?.value;
  if (!token) {
    redirect({ href: `/login?returnTo=${encodeURIComponent(`/projects/${id}/edit`)}`, locale });
  }
  const [result, me, skills] = await Promise.all([
    fetchProject(id, token!),
    fetchAuthMe(token!),
    fetchSkills(),
  ]);
  if (!result.ok) notFound();
  const project = result.data.item;
  const viewerId = me.ok ? (me.data.id ?? me.data.userId) : null;
  if (project.owner.id !== viewerId) {
    redirect({ href: `/projects/${id}`, locale });
  }
  return (
    <ProjectFormPage
      skills={skills.ok ? skills.data.items : []}
      initial={project}
      ownerId={project.owner.id}
    />
  );
}
