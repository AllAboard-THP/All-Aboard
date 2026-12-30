import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { Page } from "@allaboard/ui/components/page-header";

import { ProfileContent } from "@/components/features/profile-content";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import {
  fetchAuthMe,
  fetchMissionAlerts,
  fetchMyBlocks,
  fetchSkills,
  fetchSubjects,
} from "@/lib/api-server";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const t = await getTranslations("profile");
  const tFeed = await getTranslations("feed");
  const locale = (await getLocale()) as AppLocale;
  const cookieStore = await cookies();
  const token = cookieStore.get("access_token")?.value;

  if (!token) {
    return (
      <Page>
        <Alert data-testid="profile-unauthenticated">
          <AlertTitle>{t("loginRequiredTitle")}</AlertTitle>
          <AlertDescription>
            {t.rich("loginRequiredDescription", {
              link: () => (
                <Link href="/login?returnTo=%2Fprofile" className="link">
                  {t("loginRequiredLink")}
                </Link>
              ),
            })}
          </AlertDescription>
        </Alert>
      </Page>
    );
  }

  const [meResult, subjectsResult, blocksResult, skillsResult, alertsResult] = await Promise.all([
    fetchAuthMe(token),
    fetchSubjects(),
    fetchMyBlocks(token),
    fetchSkills(),
    fetchMissionAlerts(token),
  ]);

  if (!meResult.ok) {
    return (
      <Page>
        <Alert variant="destructive" data-testid="profile-load-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{meResult.error}</AlertDescription>
        </Alert>
        <div>
          <Button variant="outline" asChild>
            <Link href="/">{tFeed("backToFeed")}</Link>
          </Button>
        </div>
      </Page>
    );
  }

  return (
    <ProfileContent
      profile={meResult.data}
      subjects={subjectsResult.ok ? subjectsResult.data.items : []}
      locale={locale}
      blockedMembers={blocksResult.ok ? blocksResult.data.items : null}
      skills={skillsResult.ok ? skillsResult.data.items : []}
      missionAlerts={alertsResult.ok ? alertsResult.data.items.map((skill) => skill.id) : null}
    />
  );
}
