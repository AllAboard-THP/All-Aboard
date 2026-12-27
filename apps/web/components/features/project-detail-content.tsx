import type { Project, ProjectContributor } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { Card, CardContent } from "@allaboard/ui/components/card";
import { Page, PageColumns, PageHeader } from "@allaboard/ui/components/page-header";
import { Panel } from "@allaboard/ui/components/panel";
import { Node, Row, Rows, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { ProjectCoverRemoveButton } from "@/components/features/project-cover-remove-button";
import { ProjectDeleteButton } from "@/components/features/project-delete-button";
import { ProjectInvitationAnswer } from "@/components/features/project-invitation-answer";
import { ProjectInvitationTerms } from "@/components/features/project-invitation-terms";
import { ProjectJoinedPanel } from "@/components/features/project-joined-panel";
import { ProjectLeaveButton } from "@/components/features/project-leave-button";
import { ProjectMarkdown } from "@/components/features/project-markdown";
import { ProjectMyRepoProof } from "@/components/features/project-my-repo-proof";
import { ProjectMySkills } from "@/components/features/project-my-skills";
import { ProjectReportDialog } from "@/components/features/project-report-dialog";
import { ProjectRepositoryInfo } from "@/components/features/project-repository";
import { ProjectOpenSpots } from "@/components/features/project-open-spots";
import { ProjectNames } from "@/components/features/project-names";
import { ProjectUpdates } from "@/components/features/project-updates";
import { ProjectVotePanel } from "@/components/features/project-vote-panel";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { DEMO_LINK_REL, demoHost } from "@/lib/demo-link";
import { formatDate } from "@/lib/format-datetime";
import { coverSrc } from "@/lib/project-cover";

/** The demo goes under the team's buttons: side by side, they leave no room for the title. */
const TEAM_ACTIONS =
  "flex w-full flex-wrap items-center gap-2 max-sm:[&>*:not(:only-child)]:grow md:max-w-[26rem] md:justify-end";

type Props = {
  project: Project;
  viewerId: string;
  viewerIsAdmin: boolean;
  /** Logged-out visitors read the page and get "Sign in to give a +1". */
  signedIn: boolean;
  /** The viewer comes from accepting the invitation. */
  justJoined?: boolean;
};

/** `/projects/[id]`: reads like a README, then "Continue on GitHub". */
export async function ProjectDetailContent({
  project,
  viewerId,
  viewerIsAdmin,
  signedIn,
  justJoined = false,
}: Props) {
  const t = await getTranslations("projects");
  const locale = (await getLocale()) as AppLocale;
  const isOwner = project.owner.id === viewerId;
  const isContributor = [...project.contributors, ...project.newContributors].some(
    (person) => person.id === viewerId,
  );
  const spots = project.spots ?? [];
  const repoNote = ({ repoProof }: ProjectContributor) =>
    repoProof ?
      t(`repo.note.${repoProof.kind}`, { count: repoProof.commitCount ?? 1 })
    : null;

  /** Offered once: at the top right after joining, then under the repository. */
  const offerGithub =
    justJoined && isContributor && project.repoCheck?.status === "not_connected";

  const canReport = signedIn && !isOwner && !isContributor;

  const demo =
    project.demoUrl ?
      <Button variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal md:max-w-[18rem]" asChild>
        <a
          href={project.demoUrl}
          target="_blank"
          rel={DEMO_LINK_REL}
          data-testid="project-demo-link"
        >
          <span className="flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-center">
            <span>{t("demoCta")} ↗</span>
            <span className="text-meta font-[450] [overflow-wrap:anywhere] text-muted-foreground">
              {demoHost(project.demoUrl)}
            </span>
          </span>
        </a>
      </Button>
    : null;

  const hasBody = Boolean(project.bodyMarkdown || project.githubRepoUrl);
  const support = (
    <>
      <ProjectVotePanel
        // Joining or leaving the team changes the count and the controls: start over.
        key={isContributor ? "team" : "member"}
        projectId={project.id}
        initialCount={project.voteCount}
        initialVoted={project.viewerHasVoted ?? false}
        initialSignature={project.viewerVoteSignature}
        skills={project.skills}
        initialVouches={project.skillVouches}
        initialViewerSkillIds={project.viewerVouchedSkillIds ?? []}
        proof={project.proof}
        isOwner={isOwner}
        isContributor={isContributor}
        signedIn={signedIn}
        team={[project.owner, ...project.contributors]}
        initialMissingIds={project.viewerVoteMissingIds ?? []}
      />

      {isContributor && project.skills.length > 0 ?
        <ProjectMySkills
          projectId={project.id}
          skills={project.skills}
          initial={project.viewerContributionSkillIds ?? []}
        />
      : null}

      {project.helpRequests && project.helpRequests.length > 0 ?
        <section
          className="surface-card surface-card--arrival"
          aria-labelledby="project-help-title"
          data-testid="project-help"
        >
          <div className="px-(--gutter) pt-5 pb-4">
            <h2 id="project-help-title" className="text-heading m-0 text-foreground">
              {t("hub.lookingForHelp")}
            </h2>
            {isOwner || isContributor ? null : (
              <p className="mt-1.5 mb-0 text-sm leading-relaxed text-copy">{t("help.description")}</p>
            )}
          </div>
          <Rows bare className="inset-rule">
            {project.helpRequests.map((item) => (
              <li key={item.id}>
                <Row
                  className="py-4"
                  node={<Node />}
                  head={
                    <RowTitle as="h3">
                      <Link href={`/requests/${item.id}`}>{typesetTitle(item.title)}</Link>
                    </RowTitle>
                  }
                  status={
                    item.urgent ?
                      <Badge variant="destructive">{t("help.urgent")}</Badge>
                    : undefined
                  }
                >
                  <p className="mt-1 mb-0 text-meta text-copy">
                    {formatDate(item.createdAt, locale)} ·{" "}
                    {t("help.answers", { count: item.responsesCount })}
                  </p>
                </Row>
              </li>
            ))}
          </Rows>
        </section>
      : null}
    </>
  );

  return (
    <Page width={hasBody ? "aside" : "reading"}>
      <PageHeader
        back={
          <Link href={`/users/${project.owner.id}`}>
            {t("backToProfile", { name: project.owner.displayName })}
          </Link>
        }
        title={typesetTitle(project.title)}
        titleTestId="project-title"
        description={typesetTitle(project.summary)}
        status={
          project.repoProof ?
            <Badge data-testid="project-repo-badge">{t(`repo.badge.${project.repoProof.kind}`)}</Badge>
          : undefined
        }
        meta={
          <>
            <span>
              {t.rich(project.contributors.length > 0 ? "byTeam" : "byOwner", {
                date: formatDate(project.createdAt, locale),
                team: () => (
                  <ProjectNames
                    people={project.contributors}
                    locale={locale}
                    note={repoNote}
                  />
                ),
                owner: () => (
                  <Link href={`/users/${project.owner.id}`} className="link-quiet">
                    {project.owner.displayName}
                  </Link>
                ),
              })}
            </span>
            {project.newContributors.length > 0 ?
              // Apart from the team: they have not been credited yet (slice 16).
              <span data-testid="project-just-joined">
                {t.rich("justJoined", {
                  count: project.newContributors.length,
                  people: () => (
                    <ProjectNames people={project.newContributors} locale={locale} note={repoNote} />
                  ),
                })}
              </span>
            : null}
            {project.skills.length > 0 ?
              <span>{project.skills.map((skill) => skill.label).join(", ")}</span>
            : null}
          </>
        }
        actions={
          isOwner ?
            <div className={TEAM_ACTIONS}>
              <Button variant="outline" asChild>
                <Link href={`/projects/${project.id}/edit`}>{t("editCta")}</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={`/projects/${project.id}/team`} data-testid="project-team-link">
                  {t("team.title")}
                </Link>
              </Button>
              <Button asChild>
                <Link href={`/help/new?project=${project.id}`} data-testid="project-ask-help">
                  {t("help.askCta")}
                </Link>
              </Button>
              {demo}
            </div>
          : isContributor ?
            <div className={TEAM_ACTIONS}>
              <Button asChild>
                <Link href={`/help/new?project=${project.id}`} data-testid="project-ask-help">
                  {t("help.askCta")}
                </Link>
              </Button>
              {demo}
            </div>
          : (demo ?? undefined)
        }
      />

      {project.viewerInvitation ?
        <Panel
          title={t("invitation.pageTitle", { name: project.owner.displayName })}
          status={t("invitation.until", {
            date: formatDate(project.viewerInvitation.expiresAt, locale),
          })}
          data-testid="project-invitation"
        >
          <div className="flex flex-col gap-5 px-(--gutter) py-5 text-sm leading-relaxed text-copy">
            <ProjectInvitationTerms />
            <ProjectInvitationAnswer
              projectId={project.id}
              skills={project.skills}
              hasVoted={project.viewerHasVoted ?? false}
              main
            />
          </div>
        </Panel>
      : null}

      {offerGithub ? <ProjectJoinedPanel projectId={project.id} /> : null}

      {project.cover ?
        // eslint-disable-next-line @next/next/no-img-element -- already sized by the API
        <img
          src={coverSrc(project.id, project.cover.version)}
          alt={project.cover.alt ?? ""}
          width={1600}
          height={900}
          fetchPriority="high"
          className="aspect-video h-auto w-full rounded-lg bg-card object-cover"
          data-testid="project-cover"
        />
      : null}

      {spots.length > 0 ?
        <ProjectOpenSpots
          project={project}
          spots={spots}
          signedIn={signedIn}
          isOwner={isOwner}
          canApply={signedIn && !isOwner && !isContributor && !project.viewerInvitation}
        />
      : null}

      <ProjectUpdates
        projectId={project.id}
        updates={project.updates ?? []}
        viewerId={viewerId}
        // Someone who just joined writes once the owner has credited them.
        canPost={isOwner || project.contributors.some((person) => person.id === viewerId)}
        canDeleteAll={isOwner || viewerIsAdmin}
      />

      {hasBody ?
        <PageColumns>
          <aside aria-label={t("supportAria")} className="flex flex-col gap-6 [--gutter:1.25rem]">
            {support}
          </aside>
          <Card>
            <CardContent className="flex flex-col gap-6">
              {project.bodyMarkdown ?
                <div>
                  <ProjectMarkdown source={project.bodyMarkdown} />
                  {project.readmeImportedAt ?
                    <p className="mt-5 mb-0 text-meta text-muted-foreground">
                      {t("importedFromGithub", { date: formatDate(project.readmeImportedAt, locale) })}
                    </p>
                  : null}
                </div>
              : null}

              {project.githubRepoUrl ?
                <div className={project.bodyMarkdown ? "border-t border-border pt-5" : undefined}>
                  <a
                    href={project.githubRepoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="link"
                    data-testid="project-github-link"
                  >
                    {t("continueOnGithub")} →
                  </a>
                  <p className="mt-1 mb-0 text-meta break-all text-muted-foreground">
                    {project.githubRepoUrl.replace(/^https:\/\/github\.com\//, "")}
                  </p>
                  <ProjectRepositoryInfo project={project} locale={locale} />
                  {project.repoCheck && !offerGithub ?
                    <ProjectMyRepoProof
                      projectId={project.id}
                      check={project.repoCheck}
                      isOwner={isOwner}
                    />
                  : null}
                </div>
              : null}
            </CardContent>
          </Card>
        </PageColumns>
      : support}

      {isOwner || isContributor || viewerIsAdmin || canReport ?
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {isContributor ? <ProjectLeaveButton projectId={project.id} /> : null}
          {viewerIsAdmin && !isOwner ?
            <Button variant="quiet" className="ml-0" asChild>
              <Link href={`/projects/${project.id}/team`}>{t("team.title")}</Link>
            </Button>
          : null}
          {viewerIsAdmin && !isOwner && project.cover ?
            <ProjectCoverRemoveButton projectId={project.id} />
          : null}
          {isOwner || viewerIsAdmin ?
            <ProjectDeleteButton
              projectId={project.id}
              ownerId={project.owner.id}
              contributors={project.contributors.length + project.newContributors.length}
            />
          : null}
          {canReport ? <ProjectReportDialog projectId={project.id} /> : null}
        </div>
      : null}
    </Page>
  );
}
