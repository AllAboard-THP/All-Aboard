import type { AuthMeResponse, BlockedMember, Skill, Subject } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@allaboard/ui/components/card";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";

import { BlockedMembersPanel } from "@/components/features/blocked-members-panel";
import { MissionAlertChoices } from "@/components/features/mission-alerts";
import { ProfileAvatar } from "@/components/features/profile-avatar";
import { PrivacyForm } from "@/components/features/privacy-form";
import { ProfileForm } from "@/components/features/profile-form";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { roleLabel } from "@/lib/role-label";

type Props = {
  profile: AuthMeResponse;
  subjects: Subject[];
  locale: AppLocale;
  /** Null when they could not be loaded: the panel is hidden. */
  blockedMembers: BlockedMember[] | null;
  skills: Skill[];
  /** Skills with an alert about new missions. Null when they could not be loaded. */
  missionAlerts: string[] | null;
};

export async function ProfileContent({
  profile,
  subjects,
  locale,
  blockedMembers,
  skills,
  missionAlerts,
}: Props) {
  const t = await getTranslations("profile");
  const tAlerts = await getTranslations("missions.alerts");
  const tRoles = await getTranslations("admin.users");
  const displayName =
    profile.fullName?.trim() ||
    profile.displayName?.trim() ||
    profile.userId;

  return (
    <Page>
      <PageHeader
        leading={<ProfileAvatar name={displayName} src={profile.avatarUrl} />}
        title={t("title")}
        description={t("description")}
        meta={
          <>
            <span className="text-copy">{roleLabel(profile.role, (key) => tRoles(key))}</span>
            <Link href={`/users/${profile.userId}`} className="stat-link">
              {t("viewPublicProfile")}
            </Link>
            <Link href="/me/posts" className="stat-link">
              {t("myPostsLink")}
            </Link>
            <Link href="/me/bookmarks" className="stat-link">
              {t("myBookmarksLink")}
            </Link>
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>{t("settingsTitle")}</CardTitle>
          <CardDescription>{t("settingsDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileForm
            initialProfile={profile}
            subjects={subjects}
            locale={locale}
          />
        </CardContent>
      </Card>

      {missionAlerts && skills.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{tAlerts("cardTitle")}</CardTitle>
            <CardDescription>{tAlerts("cardDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <MissionAlertChoices skills={skills} initial={missionAlerts} />
          </CardContent>
        </Card>
      ) : null}

      {/* Missing for a moment when the API is older than the site. */}
      {profile.contactPolicy ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("privacy.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            <PrivacyForm
              initial={{
                contactPolicy: profile.contactPolicy,
                connectionsVisibility: profile.connectionsVisibility,
                searchable: profile.searchable,
              }}
            />
          </CardContent>
        </Card>
      ) : null}

      {blockedMembers ? <BlockedMembersPanel members={blockedMembers} locale={locale} /> : null}
    </Page>
  );
}
