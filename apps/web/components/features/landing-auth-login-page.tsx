"use client";

import { useTranslations } from "next-intl";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Card, CardContent } from "@allaboard/ui/components/card";

import { AuthPageShell } from "@/components/features/auth-page-shell";
import { PasskeyLoginForm } from "@/components/features/passkey-login-form";
import { Link } from "@/i18n/navigation";
import { DEFAULT_POST_LOGIN_PATH } from "@/lib/app-routes";

type Props = {
  returnTo?: string;
  /** Back from Google: the address is on an account that Google may not open. */
  googleAccountExists?: boolean;
};

/** Dedicated login page: chrome header + passkey form (separate from marketing `/`). */
export function LandingAuthLoginPage({
  returnTo = DEFAULT_POST_LOGIN_PATH,
  googleAccountExists = false,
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
        <CardContent className="grid gap-4">
          {googleAccountExists ? (
            <Alert data-testid="google-account-exists">
              <AlertTitle>{t("googleAccountExistsTitle")}</AlertTitle>
              <AlertDescription>
                <p className="m-0">{t("googleAccountExists")}</p>
                <p className="m-0">{t("googleAccountNotMine")}</p>
              </AlertDescription>
            </Alert>
          ) : null}
          <PasskeyLoginForm returnTo={returnTo} />
        </CardContent>
      </Card>
    </AuthPageShell>
  );
}
