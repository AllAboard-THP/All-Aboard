import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";

import { UserPublicContent } from "@/components/features/user-public-content";
import { Link } from "@/i18n/navigation";
import type { UserCertificationsData } from "@/components/features/user-certifications-card";
import {
  fetchAuthMe,
  fetchCertificationEligibility,
  fetchPublicUser,
  fetchSkills,
  fetchUserCertifications,
  fetchUserExperiences,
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
    const [certifications, experiencesResult, projectsResult, resourceScoreResult] =
      await Promise.all([
        loadCertifications(id, token, viewerId),
        fetchUserExperiences(id),
        fetchUserProjects(id),
        fetchUserResourceScore(id),
      ]);
    return (
      <UserPublicContent
        userId={id}
        data={result.data}
        params={pageParams}
        viewerId={viewerId}
        certifications={certifications}
        experiences={experiencesResult.ok ? experiencesResult.data.items : null}
        projects={projectsResult.ok ? projectsResult.data.items : null}
        resourceScore={resourceScoreResult.ok ? resourceScoreResult.data : null}
      />
    );
  }

  if (result.status === 404 || result.error === "not_found") {
    return (
      <div className="mx-auto w-full max-w-3xl p-6">
        <Alert variant="destructive" data-testid="user-not-found">
          <AlertTitle>{t("notFoundTitle")}</AlertTitle>
          <AlertDescription>{t("notFoundDescription", { id })}</AlertDescription>
        </Alert>
        <div className="mt-4">
          <Button variant="outline" asChild>
            <Link href="/">{tFeed("backToFeed")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl p-6">
      <Alert variant="destructive" data-testid="user-load-error">
        <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
        <AlertDescription>{result.error}</AlertDescription>
      </Alert>
      <div className="mt-4">
        <Button variant="outline" asChild>
          <Link href="/">{tFeed("backToFeed")}</Link>
        </Button>
      </div>
    </div>
  );
}
