import type { AuthMeResponse, Subject } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@allaboard/ui/components/card";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";

import { ProfileAvatar } from "@/components/features/profile-avatar";
import { ProfileForm } from "@/components/features/profile-form";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { roleLabel } from "@/lib/role-label";

type Props = {
  profile: AuthMeResponse;
  subjects: Subject[];
  locale: AppLocale;
};

export async function ProfileContent({ profile, subjects, locale }: Props) {
  const t = await getTranslations("profile");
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
    </Page>
  );
}
