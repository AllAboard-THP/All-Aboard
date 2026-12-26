import type { Mission } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription, AlertTitle } from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { ChoiceRow } from "@allaboard/ui/components/choice-row";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Rows } from "@allaboard/ui/components/rows";

import { MissionCard } from "@/components/features/mission-card";
import { Link } from "@/i18n/navigation";
import {
  MISSION_KINDS,
  missionsHref,
  type MissionsPageParams,
} from "@/lib/missions-search-params";

type Props = {
  items: Mission[];
  error: string | null;
  params: MissionsPageParams;
  canPost: boolean;
};

export async function MissionsListContent({ items, error, params, canPost }: Props) {
  const t = await getTranslations("missions");

  const filters: { label: string; href: string; active: boolean }[] = [
    { label: t("filterAll"), href: missionsHref({ status: params.status }), active: !params.kind },
    ...MISSION_KINDS.map((kind) => ({
      label: t(`kind.${kind}`),
      href: missionsHref({ ...params, kind }),
      active: params.kind === kind,
    })),
  ];

  return (
    <Page>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/dashboard/missions">{t("dashboardLink")}</Link>
            </Button>
            {canPost ?
              <Button asChild data-testid="missions-new-cta">
                <Link href="/missions/new">{t("newCta")}</Link>
              </Button>
            : null}
          </>
        }
      />

      <ChoiceRow as="nav" aria-label={t("filtersAria")}>
        {filters.map((filter) => (
          <Button
            key={filter.href}
            size="sm"
            variant="choice"
            asChild
          >
            <Link href={filter.href} aria-current={filter.active ? "page" : undefined}>
              {filter.label}
            </Link>
          </Button>
        ))}
        <Button size="sm" variant="quiet" className="sm:ml-auto!" asChild>
          <Link
            href={missionsHref({
              ...params,
              status: params.status === "completed" ? undefined : "completed",
            })}
          >
            {params.status === "completed" ? t("showCurrent") : t("showCompleted")}
          </Link>
        </Button>
      </ChoiceRow>

      {error ?
        <Alert variant="destructive" data-testid="missions-load-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      : null}

      {!error && items.length === 0 ?
        <EmptyState
          data-testid="missions-empty"
          title={t("emptyTitle")}
          description={canPost ? t("emptyDescriptionMentor") : t("emptyDescription")}
        />
      : null}

      {!error && items.length > 0 ?
        <Rows data-testid="missions-list">
          {items.map((mission) => (
            <li key={mission.id}>
              <MissionCard mission={mission} />
            </li>
          ))}
        </Rows>
      : null}
    </Page>
  );
}
