"use client";

import { useEffect, useState } from "react";
import type { AuthMeResponse } from "@allaboard/types";

import { Card, CardContent } from "@allaboard/ui/components/card";
import { Skeleton } from "@allaboard/ui/components/skeleton";
import {
  OAuthOnboardingForm,
  type OAuthOnboardingSubmitInput,
} from "@allaboard/ui/patterns/legacy-auth-patterns";
import { useLegacyLabels } from "@allaboard/ui/i18n/storybook-locale";

import { useLocale, useTranslations } from "next-intl";

import { AuthPageShell } from "@/components/features/auth-page-shell";
import { useRouter } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { openLegalCgu } from "@/lib/open-legal-cgu";
import { submitProfileCompletion } from "@/lib/submit-profile-completion";

function OAuthOnboardingBody() {
  const labels = useLegacyLabels();
  const t = useTranslations("auth");
  const router = useRouter();
  const locale = useLocale() as AppLocale;
  const [profile, setProfile] = useState<AuthMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadMe() {
      const res = await fetch("/api/auth/me", {
        credentials: "include",
        cache: "no-store",
      });
      if (cancelled) return;
      if (res.status === 401) {
        router.replace("/");
        return;
      }
      if (!res.ok) {
        setErrorMessage(labels.auth.oauthError);
        setLoading(false);
        return;
      }
      const me = (await res.json()) as AuthMeResponse;
      if (me.cguAcceptedAt) {
        router.replace("/feed");
        return;
      }
      setProfile(me);
      setLoading(false);
    }
    void loadMe();
    return () => {
      cancelled = true;
    };
  }, [labels.auth.oauthError, router]);

  async function handleSubmit(input: OAuthOnboardingSubmitInput) {
    if (!input.acceptCgu) return;
    setSubmitting(true);
    setErrorMessage(null);

    const result = await submitProfileCompletion(input, { acceptLegal: true });
    if (!result.ok) {
      setErrorMessage(labels.auth.oauthError);
      setSubmitting(false);
      return;
    }

    router.replace("/feed");
  }

  if (loading) {
    return (
      <Card aria-busy="true">
        <CardContent className="grid gap-4">
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
          <Skeleton className="h-12" />
        </CardContent>
      </Card>
    );
  }

  return (
      <OAuthOnboardingForm
        labels={labels}
        header={false}
        initialFullName={profile?.fullName ?? profile?.displayName ?? ""}
        initialEducationLevel={profile?.educationLevel ?? ""}
        initialHeadline={profile?.headline ?? ""}
        submitting={submitting}
        notice={t("searchNotice")}
        errorMessage={errorMessage}
        onSubmit={handleSubmit}
        onCguClick={() => openLegalCgu(locale)}
      />
  );
}

export function OAuthOnboardingPage() {
  const labels = useLegacyLabels();

  return (
    <AuthPageShell
      title={labels.auth.onboardingTitle}
      accent={labels.auth.onboardingTitleAccent}
      description={labels.auth.onboardingSubtitle}
    >
      <OAuthOnboardingBody />
    </AuthPageShell>
  );
}
