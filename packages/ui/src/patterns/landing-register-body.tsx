"use client";

import type { LegacyLabels } from "../i18n/legacy-labels";
import { DedicatedRegisterForm } from "./register-form";
import { legacyDemoToast } from "./legacy-story-feedback";

type LandingRegisterBodyProps = {
  labels: LegacyLabels;
  submitting?: boolean;
  errorMessage?: string | null;
  onSubmit?: Parameters<typeof DedicatedRegisterForm>[0]["onSubmit"];
  onGoogleSignInClick?: () => void;
  onCguClick?: () => void;
};

/** Dedicated register form body. */
export function LandingRegisterBody({
  labels,
  submitting = false,
  errorMessage,
  onSubmit,
  onGoogleSignInClick,
  onCguClick,
}: LandingRegisterBodyProps) {
  const handleSubmit =
    onSubmit ??
    ((input) => {
      legacyDemoToast(
        input.acceptCgu
          ? labels.auth.registerSubmit
          : labels.auth.acceptCgu,
      );
    });
  const handleGoogleSignIn =
    onGoogleSignInClick ??
    (() => legacyDemoToast(labels.auth.continueWithGoogle));

  return (
    <div className="mx-auto flex w-[min(100%-2.5rem,82rem)] flex-1 items-center py-10 sm:w-[min(100%-6rem,82rem)]">
      <DedicatedRegisterForm
        labels={labels}
        variant="landing"
        submitting={submitting}
        errorMessage={errorMessage}
        onSubmit={handleSubmit}
        onGoogleSignInClick={handleGoogleSignIn}
        onCguClick={onCguClick}
      />
    </div>
  );
}
