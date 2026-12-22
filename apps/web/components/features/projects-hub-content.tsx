import type { Project, Skill } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription, AlertTitle } from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@allaboard/ui/components/card";

import { ProjectHubCard } from "@/components/features/project-hub-card";
import { Link } from "@/i18n/navigation";
import { projectsHref, type ProjectsPageParams } from "@/lib/projects-search-params";

type Props = {
  items: Project[];
  hasMore: boolean;
  error: string | null;
  params: ProjectsPageParams;
  skills: Skill[];
};

/** `/projects` (projects.md, slices 6 and 8): sort, "looking for help", skill filter, pages. */
export async function ProjectsHubContent({ items, hasMore, error, params, skills }: Props) {
  const t = await getTranslations("projects.hub");
  const tCommon = await getTranslations("common");
  const activeSkill = skills.find((skill) => skill.slug === params.skill);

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
    <div className="mx-auto w-full max-w-5xl p-6">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="m-0 text-xs font-bold tracking-widest text-primary uppercase">
            {tCommon("brand")}
          </p>
          <h1
            className="mt-2 mb-2 text-3xl font-semibold text-foreground md:text-4xl"
            data-testid="projects-title"
          >
            {t("title")}
          </h1>
          <p className="m-0 max-w-prose text-base text-muted-foreground">{t("description")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/dashboard/projects">{t("myProjects")}</Link>
          </Button>
          <Button asChild data-testid="projects-new-cta">
            <Link href="/projects/new">{t("addCta")}</Link>
          </Button>
        </div>
      </header>

      <nav aria-label={t("sortAria")} className="mb-3 flex flex-wrap gap-2">
        {sorts.map((item) => (
          <Button key={item.sort} size="sm" variant={item.active ? "default" : "outline"} asChild>
            <Link href={item.href} aria-current={item.active ? "page" : undefined}>
              {t(`sort.${item.sort}`)}
            </Link>
          </Button>
        ))}
        <Button size="sm" variant={params.help ? "secondary" : "ghost"} asChild>
          <Link
            href={projectsHref({ ...params, help: params.help ? undefined : true, page: 1 })}
            aria-current={params.help ? "true" : undefined}
            data-testid="projects-help-filter"
          >
            {params.help ? "✓ " : ""}
            {t("lookingForHelp")}
          </Link>
        </Button>
      </nav>

      {skills.length > 0 ?
        <nav aria-label={t("skillsAria")} className="mb-6 flex flex-wrap gap-2">
          {skillFilters.map((item) => (
            <Button key={item.key} size="sm" variant={item.active ? "secondary" : "ghost"} asChild>
              <Link href={item.href} aria-current={item.active ? "page" : undefined}>
                {item.label}
              </Link>
            </Button>
          ))}
        </nav>
      : null}

      {error ?
        <Alert variant="destructive" data-testid="projects-load-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      : null}

      {!error && items.length === 0 ?
        <Card data-testid="projects-empty">
          <CardHeader>
            <CardTitle className="text-lg">
              {params.help ? t("emptyHelpTitle")
              : params.skill ? t("emptySkillTitle", { skill: activeSkill?.label ?? params.skill })
              : t("emptyTitle")}
            </CardTitle>
            <CardDescription>
              {params.help ? t("emptyHelpDescription") : t("emptyDescription")}
            </CardDescription>
          </CardHeader>
        </Card>
      : null}

      {!error && items.length > 0 ?
        <ul
          className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3"
          data-testid="projects-list"
        >
          {items.map((project) => (
            <li key={project.id}>
              <ProjectHubCard project={project} />
            </li>
          ))}
        </ul>
      : null}

      {!error && (params.page > 1 || hasMore) ?
        <nav aria-label={t("pagesAria")} className="mt-6 flex items-center justify-between gap-2">
          {params.page > 1 ?
            <Button variant="outline" size="sm" asChild>
              <Link href={projectsHref({ ...params, page: params.page - 1 })}>{t("previous")}</Link>
            </Button>
          : <span />}
          <span className="text-sm text-muted-foreground">{t("pageLabel", { page: params.page })}</span>
          {hasMore ?
            <Button variant="outline" size="sm" asChild>
              <Link href={projectsHref({ ...params, page: params.page + 1 })}>{t("next")}</Link>
            </Button>
          : <span />}
        </nav>
      : null}
    </div>
  );
}
