"use client";

import type { ReactNode } from "react";

import { useLegacyLabels } from "@allaboard/ui/i18n/storybook-locale";
import { AppAbstractBackground } from "@allaboard/ui/patterns/app-abstract-background";
import { AuthLayout } from "@allaboard/ui/patterns/auth-layout";
import { LandingPageShell } from "@allaboard/ui/patterns/landing-page-shell";

import { HoneycombBackdrop } from "@/components/features/honeycomb-backdrop";
import { useRouter } from "@/i18n/navigation";

type Props = {
  title: string;
  /** Words of the title set in mint. */
  accent?: string;
  description?: ReactNode;
  footer?: ReactNode;
  activeAction?: "signIn" | "signUp";
  children: ReactNode;
};

/** Sign-in, sign-up and onboarding: landing chrome, moving ribbon, form panel. */
export function AuthPageShell({ title, accent, description, footer, activeAction, children }: Props) {
  const router = useRouter();
  const labels = useLegacyLabels();

  return (
    <LandingPageShell
      labels={labels}
      background="none"
      activeAction={activeAction}
      onSignInClick={() => router.push("/login")}
      onSignUpClick={() => router.push("/register")}
      onLogoClick={() => router.push("/")}
    >
      <AppAbstractBackground ribbon={false} />
      <HoneycombBackdrop />
      <AuthLayout title={title} accent={accent} description={description} footer={footer}>
        {children}
      </AuthLayout>
    </LandingPageShell>
  );
}
