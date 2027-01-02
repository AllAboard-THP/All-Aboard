import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { MissionDetailContent } from "@/components/features/mission-detail-content";
import {
  fetchAuthMe,
  fetchMission,
  fetchMissionAlerts,
  fetchMissionInvitations,
} from "@/lib/api-server";
import { excerpt } from "@/lib/excerpt";
import { missionShareImage, requestOrigin } from "@/lib/share-image";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

/** Share metadata. `noindex` for now (missions.md, decision 13); sharing a link still works. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "metadata" });
  const robots = { index: false, follow: false };
  // Read as a visitor: a hidden mission gives nothing away.
  const result = await fetchMission(id);
  if (!result.ok) return { title: t("title"), robots };
  const { title, description: text } = result.data.item;
  const description = excerpt(text, 200);
  const origin = requestOrigin(await headers());
  const images = origin ? [missionShareImage(result.data.item, origin, locale)] : [];
  return {
    title: `${title} · ${t("title")}`,
    description,
    robots,
    openGraph: { type: "article", title, description, siteName: t("title"), images },
    twitter: {
      card: images.length > 0 ? "summary_large_image" : "summary",
      title,
      description,
      images,
    },
  };
}

/** Public (slice 3): readable logged out; a session adds the application and the controls. */
export default async function MissionPage({ params }: Props) {
  const { id } = await params;
  const token = (await cookies()).get("access_token")?.value;

  const [result, me] = await Promise.all([
    fetchMission(id, token),
    token ? fetchAuthMe(token) : Promise.resolve(null),
  ]);
  if (!result.ok) {
    if (result.status === 404) notFound();
    throw new Error(result.error);
  }
  const mission = result.data.item;
  const isAuthor = me?.ok === true && me.data.userId === mission.author.id;
  const [alerts, invitations] = await Promise.all([
    // Too late for this one: the panel offers to hear about the next.
    token && me?.ok && !mission.applicationsOpen ? fetchMissionAlerts(token) : null,
    token && isAuthor ? fetchMissionInvitations(id, token) : null,
  ]);
  return (
    <MissionDetailContent
      mission={mission}
      viewerId={me?.ok ? me.data.userId : ""}
      viewerIsAdmin={me?.ok === true && me.data.role === "admin"}
      signedIn={me?.ok === true}
      alerts={alerts?.ok ? alerts.data.items.map((skill) => skill.id) : null}
      invitations={invitations?.ok ? invitations.data : null}
    />
  );
}
