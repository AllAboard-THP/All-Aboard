/** URL state of the projects hub (`/projects`, projects.md slice 6). */
export type ProjectsSort = "recent" | "top";

export type ProjectsPageParams = {
  sort: ProjectsSort;
  /** Skill slug. */
  skill?: string;
  /** Only projects looking for help (slice 8). */
  help?: true;
  /** Only projects with an open spot; `skill` is then one its spots want (slice 17). */
  spots?: true;
  page: number;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseProjectsSearchParams(
  raw: Record<string, string | string[] | undefined>,
): ProjectsPageParams {
  const sort = first(raw.sort) === "top" ? "top" : "recent";
  const skill = first(raw.skill)?.trim();
  const page = Number(first(raw.page));
  return {
    sort,
    ...(skill ? { skill: skill.slice(0, 100) } : {}),
    ...(first(raw.help) === "1" ? { help: true as const } : {}),
    ...(first(raw.spots) === "1" ? { spots: true as const } : {}),
    page: Number.isInteger(page) && page >= 1 && page <= 1000 ? page : 1,
  };
}

/** Query string with a leading `?`; defaults are left out. */
export function buildProjectsQuery(params: ProjectsPageParams): string {
  const qs = new URLSearchParams();
  if (params.sort !== "recent") qs.set("sort", params.sort);
  if (params.skill) qs.set("skill", params.skill);
  if (params.help) qs.set("help", "1");
  if (params.spots) qs.set("spots", "1");
  if (params.page > 1) qs.set("page", String(params.page));
  const out = qs.toString();
  return out ? `?${out}` : "";
}

export function projectsHref(params: ProjectsPageParams): string {
  return `/projects${buildProjectsQuery(params)}`;
}
