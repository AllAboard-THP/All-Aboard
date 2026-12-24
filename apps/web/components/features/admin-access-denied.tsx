import { getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { Page } from "@allaboard/ui/components/page-header";

import { Link } from "@/i18n/navigation";
import type { AdminSessionDeniedReason } from "@/lib/require-admin-session";

type Props = {
  reason: AdminSessionDeniedReason;
};

export async function AdminAccessDenied({ reason }: Props) {
  const t = await getTranslations("admin");
  const tFeed = await getTranslations("feed");

  if (reason === "unauthenticated") {
    return (
      <Page>
        <Alert data-testid="admin-unauthenticated">
          <AlertTitle>{t("loginRequiredTitle")}</AlertTitle>
          <AlertDescription>
            {t.rich("loginRequiredDescription", {
              link: () => (
                <Link href="/login" className="link">
                  {t("loginRequiredLink")}
                </Link>
              ),
            })}
          </AlertDescription>
        </Alert>
      </Page>
    );
  }

  return (
    <Page>
      <Alert variant="destructive" data-testid="admin-forbidden">
        <AlertTitle>{t("forbiddenTitle")}</AlertTitle>
        <AlertDescription>{t("forbiddenDescription")}</AlertDescription>
      </Alert>
      <div>
        <Button variant="outline" asChild>
          <Link href="/feed">{tFeed("backToFeed")}</Link>
        </Button>
      </div>
    </Page>
  );
}
