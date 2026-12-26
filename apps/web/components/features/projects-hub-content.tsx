import type { Project, Skill } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription, AlertTitle } from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { ChoiceRow } from "@allaboard/ui/components/choice-row";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Rows } from "@allaboard/ui/components/rows";

import { PagePagination } from "@/components/features/page-pagination";
import { ProjectHubCard } from "@/components/features/project-hub-card";
import { FilterMenu } from "@/components/features/filter-menu";
import { Link } from "@/i18n/navigation";
import { projectsHref, type ProjectsPageParams } from "@/lib/projects-search-params";

type Props = {
  items: Project[];
  hasMore: boolean;
  error: string | null;
  params: ProjectsPageParams;
  skills: Skill[];
};

/** `/projects` (projects.md, slices 6, 8 and 17): sort, "looking for help", "open spots", skill, pages. */
export async function ProjectsHubContent({ items, hasMore, error, params, skills }: Props) {
  const t = await getTranslations("projects.hub");
  const skillLabel = skills.find((skill) => skill.slug === params.skill)?.label ?? params.skill ?? "";
  /** The spots that made the project match: with a skill, those that want it. */
  const matchingSpots = (project: Project) =>
    !params.spots ? []
    : params.skill ?
      project.openSpots.filter((spot) => spot.skills.some((skill) => skill.slug === params.skill))
    : project.openSpots;

  const sorts = (["recent", "top"] as const).map((sort) => ({
    sort,
    href: projectsHref({ ...params, sort, page: 1 }),
    active: params.sort === sort,
  }));
  const skillFilters = [
    { key: "all", label: t("allSkills"), href: projectsHref({ ...params, skill: undefined, page: 1 }), active: !params.skill },
    ...skills.map((skill) => ({
      key: skill.id,
      label: skill.label,
      href: projectsHref({ ...params, skill: skill.slug, page: 1 }),
      active: params.skill === skill.slug,
    })),
  ];

  return (
    <Page>
      <PageHeader
        title={t("title")}
        titleTestId="projects-title"
        description={t("description")}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/dashboard/projects">{t("myProjects")}</Link>
            </Button>
            <Button asChild data-testid="projects-new-cta">
              <Link href="/projects/new">{t("addCta")}</Link>
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <ChoiceRow as="nav" aria-label={t("sortAria")}>
          {sorts.map((item) => (
            <Button key={item.sort} size="sm" variant="choice" asChild>
              <Link href={item.href} aria-current={item.active ? "page" : undefined}>
                {t(`sort.${item.sort}`)}
              </Link>
            </Button>
          ))}
          <Button size="sm" variant="choice" asChild>
            <Link
              href={projectsHref({ ...params, help: params.help ? undefined : true, page: 1 })}
              aria-current={params.help ? "true" : undefined}
              data-testid="projects-help-filter"
            >
              {t("lookingForHelp")}
            </Link>
          </Button>
          <Button size="sm" variant="choice" asChild>
            <Link
              href={projectsHref({ ...params, spots: params.spots ? undefined : true, page: 1 })}
              aria-current={params.spots ? "true" : undefined}
              data-testid="projects-spots-filter"
            >
              {t("spotsFilter")}
            </Link>
          </Button>
        </ChoiceRow>
        {skills.length > 0 ?
          <FilterMenu
            name={t("skill")}
            label={t("skillsAria")}
            options={skillFilters}
            size="sm"
          />
        : null}
      </div>

      {error ?
        <Alert variant="destructive" data-testid="projects-load-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      : null}

      {!error && items.length === 0 ?
        <EmptyState
          data-testid="projects-empty"
          title={
            params.spots && params.skill ? t("emptySpotsSkillTitle", { skill: skillLabel })
            : params.spots ? t("emptySpotsTitle")
            : params.help ? t("emptyHelpTitle")
            : params.skill ? t("emptySkillTitle", { skill: skillLabel })
            : t("emptyTitle")
          }
          description={
            params.spots ? t("emptySpotsDescription")
            : params.help ? t("emptyHelpDescription")
            : t("emptyDescription")
          }
        />
      : null}

      {!error && items.length > 0 ?
        <Rows data-testid="projects-list">
          {items.map((project) => (
            <li key={project.id}>
              <ProjectHubCard project={project} spots={matchingSpots(project)} />
            </li>
          ))}
        </Rows>
      : null}

      {!error && (params.page > 1 || hasMore) ?
        <PagePagination
          ariaLabel={t("pagesAria")}
          summary={t("pageLabel", { page: params.page })}
          previous={{
            label: t("previous"),
            href: params.page > 1 ? projectsHref({ ...params, page: params.page - 1 }) : undefined,
          }}
          next={{
            label: t("next"),
            href: hasMore ? projectsHref({ ...params, page: params.page + 1 }) : undefined,
          }}
        />
      : null}
    </Page>
  );
}
