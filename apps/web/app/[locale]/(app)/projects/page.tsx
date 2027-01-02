import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

import { ProjectsHubContent } from "@/components/features/projects-hub-content";
import { redirect } from "@/i18n/navigation";
import { fetchProjects, fetchSkills } from "@/lib/api-server";
import {
  buildProjectsQuery,
  parseProjectsSearchParams,
  projectsHref,
} from "@/lib/projects-search-params";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Projects hub (projects.md, slice 6): signed in, like `/missions`. */
export default async function ProjectsPage({ searchParams }: Props) {
  const params = parseProjectsSearchParams(await searchParams);
  const token = (await cookies()).get("access_token")?.value;
  if (!token) {
    const locale = await getLocale();
    redirect({ href: `/login?returnTo=${encodeURIComponent(projectsHref(params))}`, locale });
  }

  const [result, skills] = await Promise.all([
    fetchProjects(token!, buildProjectsQuery(params)),
    fetchSkills(),
  ]);
  return (
    <ProjectsHubContent
      items={result.ok ? result.data.items : []}
      hasMore={result.ok ? result.data.hasMore : false}
      error={result.ok ? null : result.error}
      params={params}
      skills={skills.ok ? skills.data.items.filter((skill) => skill.active) : []}
    />
  );
}
