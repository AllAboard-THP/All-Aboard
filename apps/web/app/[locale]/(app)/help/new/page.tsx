import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import { Card, CardContent } from "@allaboard/ui/components/card";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import {
  HelpRequestForm,
  type HelpRequestFormProject,
} from "@/components/features/help-request-form";
import { Link } from "@/i18n/navigation";
import { fetchAuthMe, fetchProject } from "@/lib/api-server";
import { initPageLocale } from "@/lib/init-page-locale";

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ project?: string | string[] }>;
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The project to ask help for; ignored unless the viewer is on its team. */
async function teamProject(id: string): Promise<HelpRequestFormProject | undefined> {
  const token = (await cookies()).get("access_token")?.value;
  if (!token) return undefined;
  const [me, project] = await Promise.all([fetchAuthMe(token), fetchProject(id, token)]);
  if (!me.ok || !project.ok) return undefined;
  const item = project.data.item;
  const viewerId = me.data.userId;
  const team = [item.owner, ...item.contributors, ...item.newContributors];
  if (!team.some((person) => person.id === viewerId)) return undefined;
  return { id: item.id, title: item.title, tags: item.skills.map((skill) => skill.slug) };
}

export default async function NewHelpRequestPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  initPageLocale(locale);
  const { project: raw } = await searchParams;
  const projectId = typeof raw === "string" && UUID.test(raw) ? raw : undefined;
  const project = projectId ? await teamProject(projectId) : undefined;
  const t = await getTranslations("helpNew");

  return (
    <Page>
      <PageHeader
        back={
          <Link href="/feed">
            {t("backHome")}
          </Link>
        }
        title={t("title")}
        description={t("description")}
      />
      <Card>
        <CardContent>
          <HelpRequestForm
            key={project?.id ?? "none"}
            project={project}
            returnTo={projectId ? `/help/new?project=${projectId}` : "/help/new"}
          />
        </CardContent>
      </Card>
    </Page>
  );
}
