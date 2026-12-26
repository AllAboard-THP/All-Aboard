import type { Meta, StoryObj } from "@storybook/react";

import { GoogleSignInButton } from "../components/google-sign-in-button";
import { useLegacyLabels } from "../i18n/storybook-locale";
import { AppAbstractBackground } from "./app-abstract-background";
import { AuthLayout } from "./auth-layout";
import { legacyDemoToast } from "./legacy-story-feedback";
import { ForgotPasswordForm, OAuthOnboardingForm } from "./legacy-auth-patterns";
import { DedicatedRegisterForm } from "./register-form";
import {
  patternStoryParameters,
  withPatternStoryFrame,
} from "./pattern-story-frame";

const meta = {
  title: "Patterns/Auth",
  parameters: patternStoryParameters,
  tags: ["autodocs"],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

function RegisterFormStory() {
  const labels = useLegacyLabels();
  return (
    <div className="w-full max-w-lg">
      <DedicatedRegisterForm
        labels={labels}
        onSubmit={() => legacyDemoToast(labels.auth.registerSubmit)}
      />
    </div>
  );
}

function ForgotPasswordFormStory() {
  const labels = useLegacyLabels();
  return (
    <div className="w-full max-w-lg">
      <ForgotPasswordForm labels={labels} />
    </div>
  );
}

function OAuthOnboardingFormStory() {
  const labels = useLegacyLabels();
  return (
    <div className="w-full max-w-lg">
      <OAuthOnboardingForm
        labels={labels}
        onSubmit={() => legacyDemoToast(labels.auth.onboardingSubmit)}
      />
    </div>
  );
}

function AuthLayoutStory() {
  const labels = useLegacyLabels();
  return (
    <div className="relative flex min-h-dvh">
      <AppAbstractBackground />
      <AuthLayout title={labels.auth.loginTitle} description={labels.landing.description}>
        <div className="surface-card surface-card--raised p-(--gutter)">
          <GoogleSignInButton
            label={labels.auth.continueWithGoogle}
            onClick={() => legacyDemoToast(labels.auth.continueWithGoogle)}
          />
        </div>
      </AuthLayout>
    </div>
  );
}

export const AuthLayoutDefault: Story = {
  name: "AuthLayout",
  render: () => <AuthLayoutStory />,
};

export const RegisterFormDefault: Story = {
  name: "RegisterForm",
  decorators: [withPatternStoryFrame()],
  render: () => <RegisterFormStory />,
};

export const ForgotPasswordFormDefault: Story = {
  name: "ForgotPasswordForm",
  decorators: [withPatternStoryFrame()],
  render: () => <ForgotPasswordFormStory />,
};

export const OAuthOnboardingFormDefault: Story = {
  name: "OAuthOnboardingForm",
  decorators: [withPatternStoryFrame()],
  render: () => <OAuthOnboardingFormStory />,
};

function OAuthOnboardingProfileFormStory() {
  const labels = useLegacyLabels();
  return (
    <div className="w-full max-w-lg">
      <OAuthOnboardingForm
        labels={labels}
        variant="profile"
        fieldIdPrefix="profile-demo"
        showCgu={false}
        initialFullName="Inès Martin"
        initialEducationLevel="Licence MIASHS"
        initialHeadline="Étudiante data & SQL"
        onSubmit={() => legacyDemoToast(labels.auth.profileCompleteSubmit)}
      />
    </div>
  );
}

export const OAuthOnboardingProfileForm: Story = {
  name: "OAuthOnboardingProfileForm",
  decorators: [withPatternStoryFrame()],
  render: () => <OAuthOnboardingProfileFormStory />,
};
