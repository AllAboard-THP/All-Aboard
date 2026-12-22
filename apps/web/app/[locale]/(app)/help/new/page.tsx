import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@allaboard/ui/components/card";
import {
  HelpRequestForm,
  type HelpRequestFormProject,
} from "@/components/features/help-request-form";
import { MarketingPageShell } from "@/components/features/marketing-page-shell";
import { Link } from "@/i18n/navigation";
import { fetchAuthMe, fetchProject } from "@/lib/api-server";
import { initPageLocale } from "@/lib/init-page-locale";

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ project?: string | string[] }>;
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The project to ask help for; ignored unless the viewer owns it. */
async function ownedProject(id: string): Promise<HelpRequestFormProject | undefined> {
  const token = (await cookies()).get("access_token")?.value;
  if (!token) return undefined;
  const [me, project] = await Promise.all([fetchAuthMe(token), fetchProject(id, token)]);
  if (!me.ok || !project.ok) return undefined;
  const item = project.data.item;
  if (item.owner.id !== (me.data.id ?? me.data.userId)) return undefined;
  return { id: item.id, title: item.title, tags: item.skills.map((skill) => skill.slug) };
}

export default async function NewHelpRequestPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  initPageLocale(locale);
  const { project: raw } = await searchParams;
  const projectId = typeof raw === "string" && UUID.test(raw) ? raw : undefined;
  const project = projectId ? await ownedProject(projectId) : undefined;
  const t = await getTranslations("helpNew");

  return (
    <MarketingPageShell maxWidth="narrow">
      <Card>
        <CardHeader>
          <p className="m-0 text-xs font-bold tracking-widest text-primary uppercase">
            {t("eyebrow")}
          </p>
          <CardTitle className="text-2xl">{t("title")}</CardTitle>
          <CardDescription>
            {t("description")}{" "}
            <code className="text-foreground">/api/help-requests</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <HelpRequestForm
            key={project?.id ?? "none"}
            project={project}
            returnTo={projectId ? `/help/new?project=${projectId}` : "/help/new"}
          />
          <p className="mt-5">
            <Link
              href="/feed"
              className="text-sm font-semibold text-primary hover:underline"
            >
              {t("backHome")}
            </Link>
          </p>
        </CardContent>
      </Card>
    </MarketingPageShell>
  );
}
