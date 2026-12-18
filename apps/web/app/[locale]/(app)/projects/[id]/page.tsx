import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";

import { ProjectDetailContent } from "@/components/features/project-detail-content";
import { redirect } from "@/i18n/navigation";
import { fetchAuthMe, fetchProject } from "@/lib/api-server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function ProjectPage({ params }: Props) {
  const { id } = await params;
  const token = (await cookies()).get("access_token")?.value;
  if (!token) {
    const locale = await getLocale();
    redirect({ href: `/login?returnTo=${encodeURIComponent(`/projects/${id}`)}`, locale });
  }

  const [result, me] = await Promise.all([fetchProject(id, token!), fetchAuthMe(token!)]);
  if (!result.ok) {
    if (result.status === 404) notFound();
    throw new Error(result.error);
  }
  return (
    <ProjectDetailContent
      project={result.data.item}
      viewerId={me.ok ? (me.data.id ?? me.data.userId) : ""}
      viewerIsAdmin={me.ok && me.data.role === "admin"}
    />
  );
}
