"use client";

import { useTranslations } from "next-intl";

import { Card, CardContent } from "@allaboard/ui/components/card";

import { AuthPageShell } from "@/components/features/auth-page-shell";
import { PasskeyLoginForm } from "@/components/features/passkey-login-form";
import { Link } from "@/i18n/navigation";
import { DEFAULT_POST_LOGIN_PATH } from "@/lib/app-routes";

type Props = {
  returnTo?: string;
};

/** Dedicated login page: chrome header + passkey form (separate from marketing `/`). */
export function LandingAuthLoginPage({
  returnTo = DEFAULT_POST_LOGIN_PATH,
}: Props) {
  const t = useTranslations("auth");

  return (
    <AuthPageShell
      activeAction="signIn"
      title={t("loginTitle")}
      accent={t("loginTitleAccent")}
      description={t("loginDescription")}
      footer={
        <Link href="/">
          {t("backHome")}
        </Link>
      }
    >
      <Card className="surface-card--raised" data-testid="login-page-card">
        <CardContent>
          <PasskeyLoginForm returnTo={returnTo} />
        </CardContent>
      </Card>
    </AuthPageShell>
  );
}
