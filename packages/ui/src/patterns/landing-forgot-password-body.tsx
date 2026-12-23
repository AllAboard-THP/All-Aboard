"use client";

import type { LegacyLabels } from "../i18n/legacy-labels";
import { AuthLayout } from "./auth-layout";
import { ForgotPasswordForm } from "./legacy-auth-patterns";

type LandingForgotPasswordBodyProps = {
  labels: LegacyLabels;
};

/** Dedicated forgot-password body, on the frame of the sign-in pages. */
export function LandingForgotPasswordBody({
  labels,
}: LandingForgotPasswordBodyProps) {
  return (
    <AuthLayout
      title={labels.auth.forgotTitle}
      accent={labels.auth.forgotTitleAccent}
      description={labels.auth.forgotSubtitle}
    >
      <ForgotPasswordForm labels={labels} variant="landing" header={false} />
    </AuthLayout>
  );
}
