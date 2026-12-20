import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { ProjectDetailContent } from "@/components/features/project-detail-content";
import { fetchAuthMe, fetchProject } from "@/lib/api-server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

/**
 * Share metadata. `noindex` until members get a visibility setting
 * (projects.md, slice 5, decided 2026-12-20); sharing a link still works.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "metadata" });
  const result = await fetchProject(id);
  if (!result.ok) {
    return { title: t("title"), robots: { index: false, follow: false } };
  }
  const project = result.data.item;
  const title = `${project.title} · ${t("title")}`;
  return {
    title,
    description: project.summary,
    robots: { index: false, follow: false },
    openGraph: {
      type: "article",
      title: project.title,
      description: project.summary,
      siteName: t("title"),
    },
    twitter: { card: "summary", title: project.title, description: project.summary },
  };
}

/** Public (slice 5): readable logged out; a session adds the +1 and owner controls. */
export default async function ProjectPage({ params }: Props) {
  const { id } = await params;
  const token = (await cookies()).get("access_token")?.value;

  const [result, me] = await Promise.all([
    fetchProject(id, token),
    token ? fetchAuthMe(token) : Promise.resolve(null),
  ]);
  if (!result.ok) {
    if (result.status === 404) notFound();
    throw new Error(result.error);
  }
  const signedIn = Boolean(me?.ok);
  return (
    <ProjectDetailContent
      project={result.data.item}
      viewerId={me?.ok ? (me.data.id ?? me.data.userId) : ""}
      viewerIsAdmin={me?.ok === true && me.data.role === "admin"}
      signedIn={signedIn}
    />
  );
}
