"use client";

import type { LegacyLabels } from "../i18n/legacy-labels";
import { AuthLayout } from "./auth-layout";
import {
  OAuthOnboardingForm,
  type OAuthOnboardingSubmitInput,
} from "./legacy-auth-patterns";
import { legacyDemoToast } from "./legacy-story-feedback";

type LandingOnboardingBodyProps = {
  labels: LegacyLabels;
  submitting?: boolean;
  errorMessage?: string | null;
  onSubmit?: (input: OAuthOnboardingSubmitInput) => void | Promise<void>;
  onCguClick?: () => void;
};

/** OAuth onboarding body (post Google sign-in), on the frame of the sign-in pages. */
export function LandingOnboardingBody({
  labels,
  submitting = false,
  errorMessage,
  onSubmit,
  onCguClick,
}: LandingOnboardingBodyProps) {
  const handleSubmit =
    onSubmit ??
    ((input) => {
      legacyDemoToast(
        input.acceptCgu
          ? labels.auth.onboardingSubmit
          : labels.auth.acceptCgu,
      );
    });

  return (
    <AuthLayout
      title={labels.auth.onboardingTitle}
      accent={labels.auth.onboardingTitleAccent}
      description={labels.auth.onboardingSubtitle}
    >
      <OAuthOnboardingForm
        labels={labels}
        header={false}
        submitting={submitting}
        errorMessage={errorMessage}
        onSubmit={handleSubmit}
        onCguClick={onCguClick}
      />
    </AuthLayout>
  );
}
