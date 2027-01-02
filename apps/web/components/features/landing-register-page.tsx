"use client";

import { useLocale, useTranslations } from "next-intl";

import { Card, CardContent } from "@allaboard/ui/components/card";
import { GoogleSignInButton } from "@allaboard/ui/components/google-sign-in-button";
import { Separator } from "@allaboard/ui/components/separator";
import { useLegacyLabels } from "@allaboard/ui/i18n/storybook-locale";

import { AuthPageShell } from "@/components/features/auth-page-shell";
import { PasskeyRegisterForm } from "@/components/features/passkey-register-form";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { DEFAULT_POST_LOGIN_PATH } from "@/lib/app-routes";
import { openLegalCgu } from "@/lib/open-legal-cgu";

type Props = {
  returnTo?: string;
  /** False until the server has Google keys: the button would lead to an error. */
  googleEnabled?: boolean;
};

/** Dedicated register page: chrome header + passkey signup (ADR 0006, no password). */
export function LandingRegisterPage({
  returnTo = DEFAULT_POST_LOGIN_PATH,
  googleEnabled = false,
}: Props) {
  const locale = useLocale() as AppLocale;
  const labels = useLegacyLabels();
  const t = useTranslations("auth");

  return (
    <AuthPageShell
      activeAction="signUp"
      title={t("registerTitle")}
      accent={t("registerTitleAccent")}
      description={t("registerDescription")}
      footer={
        <Link href="/">
          {t("backHome")}
        </Link>
      }
    >
      <Card className="surface-card--raised" data-testid="register-page-card">
        <CardContent className="grid gap-4">
          {googleEnabled ? (
            <>
              <GoogleSignInButton
                label={labels.auth.continueWithGoogle}
                onClick={() => {
                  window.location.href = "/api/auth/google";
                }}
              />
              <div className="flex w-full items-center gap-3">
                <Separator className="flex-1" />
                <span className="text-meta text-muted-foreground">
                  {labels.auth.orContinueWithEmail}
                </span>
                <Separator className="flex-1" />
              </div>
            </>
          ) : null}
          <PasskeyRegisterForm
            returnTo={returnTo}
            onCguClick={() => openLegalCgu(locale)}
          />
        </CardContent>
      </Card>
    </AuthPageShell>
  );
}
