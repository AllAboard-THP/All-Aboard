"use client";

import { useLegacyLabels } from "@allaboard/ui/i18n/storybook-locale";
import { ForgotPasswordForm } from "@allaboard/ui/patterns/legacy-auth-patterns";

import { AuthPageShell } from "@/components/features/auth-page-shell";

export function LandingForgotPasswordPage() {
  const labels = useLegacyLabels();

  return (
    <AuthPageShell
      title={labels.auth.forgotTitle}
      accent={labels.auth.forgotTitleAccent}
      description={labels.auth.forgotSubtitle}
    >
      <ForgotPasswordForm labels={labels} variant="landing" header={false} />
    </AuthPageShell>
  );
}
