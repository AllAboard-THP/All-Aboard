import { LandingAuthLoginPage } from "@/components/features/landing-auth-login-page";
import { redirect } from "@/i18n/navigation";
import { hasValidSession } from "@/lib/has-valid-session";
import { initPageLocale } from "@/lib/init-page-locale";
import { DEFAULT_POST_LOGIN_PATH } from "@/lib/app-routes";
import { sanitizeReturnTo } from "@/lib/sanitize-return-to";

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ returnTo?: string; auth_error?: string }>;
};

export default async function PublicLoginPage({
  params,
  searchParams,
}: PageProps) {
  const { locale } = await params;
  initPageLocale(locale);
  const { returnTo: returnToParam, auth_error: authError } = await searchParams;
  const returnTo = sanitizeReturnTo(returnToParam) ?? DEFAULT_POST_LOGIN_PATH;

  if (await hasValidSession()) {
    redirect({ href: returnTo, locale });
  }

  return (
    <LandingAuthLoginPage
      returnTo={returnTo}
      googleAccountExists={authError === "google_account_exists"}
    />
  );
}
