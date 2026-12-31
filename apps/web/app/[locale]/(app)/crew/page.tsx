import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription, AlertTitle } from "@allaboard/ui/components/alert";
import { Page } from "@allaboard/ui/components/page-header";

import { CrewContent } from "@/components/features/crew-content";
import { Link } from "@/i18n/navigation";
import { fetchMyConnections, fetchSkills } from "@/lib/api-server";
import { parseCrewSearchParams } from "@/lib/crew-search-params";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function CrewPage({ searchParams }: Props) {
  const t = await getTranslations("crew");
  const token = (await cookies()).get("access_token")?.value;

  if (!token) {
    return (
      <Page>
        <Alert data-testid="crew-unauthenticated">
          <AlertTitle>{t("loginRequiredTitle")}</AlertTitle>
          <AlertDescription>
            <p className="m-0">
              {t.rich("loginRequiredDescription", {
                link: (chunks) => (
                  <Link href="/login?returnTo=%2Fcrew" className="link">
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          </AlertDescription>
        </Alert>
      </Page>
    );
  }

  const pages = parseCrewSearchParams(await searchParams);
  const [received, crew, sent, skills] = await Promise.all([
    fetchMyConnections(token, "incoming", pages.received),
    fetchMyConnections(token, "accepted", pages.page),
    fetchMyConnections(token, "outgoing", pages.sent),
    fetchSkills(),
  ]);

  if (!received.ok || !crew.ok || !sent.ok) {
    return (
      <Page>
        <Alert variant="destructive" data-testid="crew-load-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
        </Alert>
      </Page>
    );
  }

  return (
    <CrewContent
      received={received.data}
      crew={crew.data}
      sent={sent.data}
      pages={pages}
      skills={skills.ok ? skills.data.items : []}
    />
  );
}
