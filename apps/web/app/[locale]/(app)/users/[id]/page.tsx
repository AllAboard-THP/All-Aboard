import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page } from "@allaboard/ui/components/page-header";

import { UserPublicContent } from "@/components/features/user-public-content";
import { Link } from "@/i18n/navigation";
import type { UserCertificationsData } from "@/components/features/user-certifications-card";
import {
  fetchAuthMe,
  fetchCertificationEligibility,
  fetchPublicUser,
  fetchSkills,
  fetchUserCertifications,
  fetchUserConnection,
  fetchUserContact,
  fetchUserCrew,
  fetchUserExperiences,
  fetchUserMissions,
  fetchUserProjectSkillVouches,
  fetchUserProjects,
  fetchUserResourceScore,
} from "@/lib/api-server";
import { parsePublicUserSearchParams } from "@/lib/user-search-params";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Loads +1s, and the viewer's eligibility when they look at someone else. */
async function loadCertifications(
  userId: string,
  token: string | undefined,
  viewerId: string | null,
): Promise<UserCertificationsData | null> {
  const canGive = Boolean(token) && Boolean(viewerId) && viewerId !== userId;
  const [groupsResult, eligibilityResult, skillsResult, vouchesResult] = await Promise.all([
    fetchUserCertifications(userId),
    canGive ? fetchCertificationEligibility(userId, token!) : null,
    canGive ? fetchSkills() : null,
    fetchUserProjectSkillVouches(userId),
  ]);
  if (!groupsResult.ok) return null;
  const eligibility = eligibilityResult?.ok ? eligibilityResult.data : null;
  return {
    groups: groupsResult.data.items,
    eligibility,
    skills: skillsResult?.ok ? skillsResult.data.items : [],
    projectVouches: vouchesResult.ok ? vouchesResult.data.items : [],
  };
}

export default async function UserPublicPage({ params, searchParams }: Props) {
  const { id } = await params;
  const resolvedSearchParams = await searchParams;
  const pageParams = parsePublicUserSearchParams(resolvedSearchParams);
  const t = await getTranslations("profile.public");
  const tFeed = await getTranslations("feed");
  const cookieStore = await cookies();
  const token = cookieStore.get("access_token")?.value;
  let viewerId: string | null = null;
  if (token) {
    const meResult = await fetchAuthMe(token);
    if (meResult.ok) {
      viewerId = meResult.data.userId;
    }
  }

  const result = await fetchPublicUser(id, pageParams);

  if (result.ok) {
    const lookingAtSomeoneElse = viewerId !== null && viewerId !== id;
    const [
      certifications,
      experiencesResult,
      missionsResult,
      projectsResult,
      resourceScoreResult,
      viewerProjects,
      contactResult,
      connectionResult,
    ] = await Promise.all([
      loadCertifications(id, token, viewerId),
      fetchUserExperiences(id),
      fetchUserMissions(id),
      fetchUserProjects(id),
      fetchUserResourceScore(id),
      lookingAtSomeoneElse ? fetchUserProjects(viewerId!) : null,
      lookingAtSomeoneElse ? fetchUserContact(id, token!) : null,
      lookingAtSomeoneElse ? fetchUserConnection(id, token!) : null,
    ]);
    // Only the people in a crew can see it, when its owner shows it (connections.md, slice 4).
    const crewResult =
      connectionResult?.ok && connectionResult.data.state === "connected" ?
        await fetchUserCrew(id, token!, pageParams.crew ?? 1)
      : null;
    // The viewer's own projects this member is not on yet (projects.md, slice 9).
    const inviteProjects =
      viewerProjects?.ok ?
        viewerProjects.data.items
          .filter(
            (project) =>
              project.owner.id === viewerId &&
              ![...project.contributors, ...project.newContributors].some(
                (person) => person.id === id,
              ),
          )
          .map((project) => ({ id: project.id, title: project.title }))
      : [];
    return (
      <UserPublicContent
        userId={id}
        data={result.data}
        params={pageParams}
        viewerId={viewerId}
        certifications={certifications}
        experiences={experiencesResult.ok ? experiencesResult.data.items : null}
        missions={missionsResult.ok ? missionsResult.data : null}
        projects={projectsResult.ok ? projectsResult.data.items : null}
        resourceScore={resourceScoreResult.ok ? resourceScoreResult.data : null}
        inviteProjects={inviteProjects}
        contact={contactResult?.ok ? contactResult.data : null}
        connection={connectionResult?.ok ? connectionResult.data : null}
        crew={crewResult?.ok ? crewResult.data : null}
      />
    );
  }

  if (result.status === 404 || result.error === "not_found") {
    return (
      <Page>
        <EmptyState
          data-testid="user-not-found"
          title={t("notFoundTitle")}
          description={t("notFoundDescription")}
          action={
            <Link href="/" className="link">
              {tFeed("backToFeed")}
            </Link>
          }
        />
      </Page>
    );
  }

  return (
    <Page>
      <Alert variant="destructive" data-testid="user-load-error">
        <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
        <AlertDescription>{result.error}</AlertDescription>
      </Alert>
      <div>
        <Button variant="outline" asChild>
          <Link href="/">{tFeed("backToFeed")}</Link>
        </Button>
      </div>
    </Page>
  );
}
