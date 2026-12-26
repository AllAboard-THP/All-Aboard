import { LandingPresentationPage } from "@/components/features/landing-presentation-page";
import { redirect } from "@/i18n/navigation";
import { APP_HOME_PATH } from "@/lib/app-routes";
import { hasValidSession } from "@/lib/has-valid-session";
import { initPageLocale } from "@/lib/init-page-locale";

type PageProps = { params: Promise<{ locale: string }> };

export default async function PublicHomePage({ params }: PageProps) {
  const { locale } = await params;
  initPageLocale(locale);

  if (await hasValidSession()) {
    redirect({ href: APP_HOME_PATH, locale });
  }

  return <LandingPresentationPage />;
}
