import type { Mission, Skill } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription, AlertTitle } from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { ChoiceRow } from "@allaboard/ui/components/choice-row";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Rows } from "@allaboard/ui/components/rows";

import { FilterMenu } from "@/components/features/filter-menu";
import { MissionAlertOffer } from "@/components/features/mission-alerts";
import { MissionCard } from "@/components/features/mission-card";
import { NewMissions } from "@/components/features/new-missions";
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
  /** Null when the role could not be loaded: no button, and no reason given. */
  canPost: boolean | null;
  skills: Skill[];
  /** What waits for the viewer on their board. */
  waiting: number;
  /** Skills the viewer has an alert for. Null when they could not be loaded. */
  alerts: string[] | null;
  /** New missions that match an alert, the ones a filter hides included. */
  newCount: number;
};

export async function MissionsListContent({
  items,
  error,
  params,
  canPost,
  skills,
  waiting,
  alerts,
  newCount,
}: Props) {
  const t = await getTranslations("missions");

  const filters: { label: string; href: string; active: boolean }[] = [
    { label: t("filterAll"), href: missionsHref({ ...params, kind: undefined }), active: !params.kind },
    ...MISSION_KINDS.map((kind) => ({
      label: t(`kind.${kind}`),
      href: missionsHref({ ...params, kind }),
      active: params.kind === kind,
    })),
  ];
  const skillFilters = [
    {
      key: "all",
      label: t("allSkills"),
      href: missionsHref({ ...params, skill: undefined }),
      active: !params.skill,
    },
    ...skills.map((skill) => ({
      key: skill.id,
      label: skill.label,
      href: missionsHref({ ...params, skill: skill.slug }),
      active: params.skill === skill.slug,
    })),
  ];
  const skill = skills.find((one) => one.slug === params.skill);
  const skillLabel = skill?.label ?? params.skill;

  return (
    <Page>
      <NewMissions ids={items.filter((item) => item.isNew).map((item) => item.id)} count={newCount}>
        <PageHeader
          title={t("title")}
          description={
            <>
              {t("description")}
              {canPost === false ?
                <>
                  {" "}
                  <span data-testid="missions-who-can-post">{t("whoCanPost")}</span>
                </>
              : null}
            </>
          }
          actions={
            <>
              <Button variant="outline" asChild>
                <Link href="/dashboard/missions" data-testid="missions-board-link">
                  {waiting > 0 ? t("dashboardLinkCount", { count: waiting }) : t("dashboardLink")}
                </Link>
              </Button>
              {canPost ?
                <Button asChild data-testid="missions-new-cta">
                  <Link href="/missions/new">{t("newCta")}</Link>
                </Button>
              : null}
            </>
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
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
            <Button size="sm" variant="quiet" asChild>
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
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="choice" className="border-border" asChild>
              <Link
                href={missionsHref({ ...params, where: params.where ? undefined : "remote" })}
                aria-current={params.where ? "true" : undefined}
                data-testid="missions-remote"
              >
                {t("filterRemote")}
              </Link>
            </Button>
            {skills.length > 0 ?
              <FilterMenu
                name={t("skill")}
                label={t("skillsAria")}
                options={skillFilters}
                size="sm"
              />
            : null}
          </div>
        </div>

        {skill && alerts ?
          <MissionAlertOffer key={skill.id} skills={[skill]} initial={alerts} />
        : null}

        {error ?
          <Alert variant="destructive" data-testid="missions-load-error">
            <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        : null}

        {!error && items.length === 0 ?
          <EmptyState
            data-testid="missions-empty"
            title={
              skillLabel ? t("emptySkillTitle", { skill: skillLabel })
              : params.where ? t("emptyRemoteTitle")
              : t("emptyTitle")
            }
            description={
              canPost && !skillLabel && !params.where ?
                t("emptyDescriptionMentor")
              : t("emptyDescription")
            }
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
      </NewMissions>
    </Page>
  );
}
