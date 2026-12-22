import type { Project } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@allaboard/ui/components/card";

import { ProjectDeleteButton } from "@/components/features/project-delete-button";
import { ProjectMarkdown } from "@/components/features/project-markdown";
import { ProjectVotePanel } from "@/components/features/project-vote-panel";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";

type Props = {
  project: Project;
  viewerId: string;
  viewerIsAdmin: boolean;
  /** Logged-out visitors read the page and get "Sign in to give a +1". */
  signedIn: boolean;
};

/** `/projects/[id]`: reads like a README, then "Continue on GitHub". */
export async function ProjectDetailContent({
  project,
  viewerId,
  viewerIsAdmin,
  signedIn,
}: Props) {
  const t = await getTranslations("projects");
  const locale = (await getLocale()) as AppLocale;
  const isOwner = project.owner.id === viewerId;

  return (
    <div className="mx-auto w-full max-w-3xl p-6">
      <p className="mb-4">
        <Link
          href={`/users/${project.owner.id}`}
          className="text-sm font-semibold text-primary hover:underline"
        >
          {t("backToProfile", { name: project.owner.displayName })}
        </Link>
      </p>
      <Card>
        <CardHeader className="gap-2">
          <CardTitle>
            <h1 className="m-0 text-2xl font-semibold" data-testid="project-title">
              {project.title}
            </h1>
          </CardTitle>
          <p className="m-0 text-sm text-muted-foreground">
            {t.rich("byOwner", {
              date: formatDate(project.createdAt, locale),
              owner: () => (
                <Link
                  href={`/users/${project.owner.id}`}
                  className="font-medium text-primary hover:underline"
                >
                  {project.owner.displayName}
                </Link>
              ),
            })}
          </p>
          <p className="m-0 text-base text-foreground">{project.summary}</p>
          <ProjectVotePanel
            projectId={project.id}
            initialCount={project.voteCount}
            initialVoted={project.viewerHasVoted ?? false}
            initialSignature={project.viewerVoteSignature}
            skills={project.skills}
            initialVouches={project.skillVouches}
            initialViewerSkillIds={project.viewerVouchedSkillIds ?? []}
            proof={project.proof}
            isOwner={isOwner}
            signedIn={signedIn}
          />
          {project.skills.length > 0 ?
            <div className="flex flex-wrap gap-1">
              {project.skills.map((skill) => (
                <Badge key={skill.id} variant="outline">
                  {skill.label}
                </Badge>
              ))}
            </div>
          : null}
          {isOwner || viewerIsAdmin ?
            <div className="flex flex-wrap gap-2 pt-1">
              {isOwner ?
                <>
                  <Button size="sm" asChild>
                    <Link href={`/help/new?project=${project.id}`} data-testid="project-ask-help">
                      {t("help.askCta")}
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/projects/${project.id}/edit`}>{t("editCta")}</Link>
                  </Button>
                </>
              : null}
              <ProjectDeleteButton projectId={project.id} ownerId={project.owner.id} />
            </div>
          : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {project.helpRequests && project.helpRequests.length > 0 ?
            <section
              className="rounded-md border border-primary/50 p-4"
              aria-labelledby="project-help-title"
              data-testid="project-help"
            >
              <h2 id="project-help-title" className="m-0 text-base font-semibold text-foreground">
                {t("hub.lookingForHelp")}
              </h2>
              <p className="m-0 mt-1 text-sm text-muted-foreground">{t("help.description")}</p>
              <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
                {project.helpRequests.map((item) => (
                  <li key={item.id} className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/requests/${item.id}`}
                        className="font-medium break-words text-primary hover:underline"
                      >
                        {item.title}
                      </Link>
                      {item.urgent ?
                        <Badge variant="destructive">{t("help.urgent")}</Badge>
                      : null}
                    </div>
                    <p className="m-0 text-xs text-muted-foreground">
                      {formatDate(item.createdAt, locale)} ·{" "}
                      {t("help.answers", { count: item.responsesCount })}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          : null}

          {project.bodyMarkdown ?
            <div className="border-t border-border pt-4">
              <ProjectMarkdown source={project.bodyMarkdown} />
              {project.readmeImportedAt ?
                <p className="m-0 mt-4 text-xs text-muted-foreground">
                  {t("importedFromGithub", { date: formatDate(project.readmeImportedAt, locale) })}
                </p>
              : null}
            </div>
          : null}

          {project.githubRepoUrl ?
            <div className="border-t border-border pt-4">
              <a
                href={project.githubRepoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-base font-semibold text-primary hover:underline"
                data-testid="project-github-link"
              >
                {t("continueOnGithub")} →
              </a>
              <p className="m-0 mt-1 text-xs break-all text-muted-foreground">
                {project.githubRepoUrl.replace(/^https:\/\/github\.com\//, "")}
              </p>
            </div>
          : null}
        </CardContent>
      </Card>
    </div>
  );
}
