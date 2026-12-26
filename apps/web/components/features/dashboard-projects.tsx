import type { MyProjectApplication, Project, ProjectInvitation } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Alert, AlertDescription } from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Panel } from "@allaboard/ui/components/panel";
import { PlusOnes } from "@allaboard/ui/components/plus-ones";
import { Row, RowFooter, RowMeta, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { ProjectInvitationAnswer } from "@/components/features/project-invitation-answer";
import { ProjectInvitationTerms } from "@/components/features/project-invitation-terms";
import { ProjectLeaveButton } from "@/components/features/project-leave-button";
import { ProjectMyApplications } from "@/components/features/project-my-applications";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";

type Props = {
  userId: string;
  /** Null when the list could not be loaded. */
  items: Project[] | null;
  invitations: ProjectInvitation[];
  applications: MyProjectApplication[];
};

/** `/dashboard/projects`: invitations, applications, then the projects the viewer owns or contributes to. */
export async function DashboardProjects({ userId, items, invitations, applications }: Props) {
  const t = await getTranslations("projects.dashboard");
  const tCard = await getTranslations("profile.public.projects");
  const tHub = await getTranslations("projects.hub");
  const tHelp = await getTranslations("projects.help");
  const tInvitation = await getTranslations("projects.invitation");
  const locale = (await getLocale()) as AppLocale;

  return (
    <Page>
      <PageHeader
        title={t("title")}
        description={t("description")}
        meta={
          <Link href={`/users/${userId}`} className="stat-link">
            {t("profileLink")}
          </Link>
        }
        actions={
          <Button asChild>
            <Link href="/projects/new" data-testid="dashboard-project-add">
              {t("addCta")}
            </Link>
          </Button>
        }
      />

      {invitations.length > 0 ?
        <Panel
          title={tInvitation("listTitle", { count: invitations.length })}
          status={tInvitation("waiting", { count: invitations.length })}
          data-testid="dashboard-project-invitations"
        >
          <div className="px-(--gutter) py-5 text-sm leading-relaxed text-copy">
            <ProjectInvitationTerms />
          </div>
          <Rows bare className="inset-rule">
            {invitations.map((invitation) => (
              <li key={invitation.project.id}>
                <Row
                  head={
                    <RowTitle as="h3">
                      <Link href={`/projects/${invitation.project.id}`}>
                        {typesetTitle(invitation.project.title)}
                      </Link>
                    </RowTitle>
                  }
                  footer={
                    <ProjectInvitationAnswer
                      projectId={invitation.project.id}
                      skills={invitation.project.skills}
                      hasVoted={invitation.viewerHasVoted}
                    />
                  }
                >
                  <RowText>{invitation.project.summary}</RowText>
                  <RowMeta className="mt-1.5">
                    <span>
                      {tInvitation.rich("from", {
                        owner: () => (
                          <Link href={`/users/${invitation.owner.id}`} className="link-quiet">
                            {invitation.owner.displayName}
                          </Link>
                        ),
                      })}
                    </span>
                    <span>{tInvitation("until", { date: formatDate(invitation.expiresAt, locale) })}</span>
                  </RowMeta>
                </Row>
              </li>
            ))}
          </Rows>
        </Panel>
      : null}

      {applications.length > 0 ? <ProjectMyApplications items={applications} /> : null}

      {items === null ?
        <Alert variant="destructive">
          <AlertDescription>{t("loadError")}</AlertDescription>
        </Alert>
      : items.length === 0 ?
        <EmptyState data-testid="dashboard-projects-empty" title={t("empty")} />
      : <Rows>
          {items.map((item) => (
            <li key={item.id}>
              <Row
                data-testid="dashboard-project-item"
                head={
                  <RowTitle>
                    <Link href={`/projects/${item.id}`}>{typesetTitle(item.title)}</Link>
                  </RowTitle>
                }
                status={
                  item.voteCount > 0 || item.lookingForHelp ?
                    <>
                      {item.lookingForHelp ?
                        <Badge data-testid="project-looking-for-help">{tHub("lookingForHelp")}</Badge>
                      : null}
                      {item.voteCount > 0 ?
                        <PlusOnes className="text-[1.35rem]" text={tCard("votes", { count: item.voteCount })} />
                      : null}
                    </>
                  : undefined
                }
                footer={
                  <RowFooter
                    meta={
                      item.skills.length > 0 || item.owner.id !== userId ?
                        <>
                          {item.owner.id !== userId ?
                            <span data-testid="project-item-with">
                              {tCard.rich("with", {
                                owner: () => (
                                  <Link href={`/users/${item.owner.id}`} className="link-quiet">
                                    {item.owner.displayName}
                                  </Link>
                                ),
                              })}
                            </span>
                          : null}
                          {item.skills.length > 0 ?
                            <span>{item.skills.map((skill) => skill.label).join(", ")}</span>
                          : null}
                        </>
                      : null
                    }
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/help/new?project=${item.id}`} data-testid="project-ask-help">
                          {tHelp("askCta")}
                        </Link>
                      </Button>
                      {item.owner.id === userId ?
                        <>
                          <Button variant="quiet" size="sm" asChild>
                            <Link href={`/projects/${item.id}/edit`}>{t("editCta")}</Link>
                          </Button>
                          <Button variant="quiet" size="sm" asChild>
                            <Link href={`/projects/${item.id}/team`}>{t("teamCta")}</Link>
                          </Button>
                        </>
                      : null}
                      <Button variant="quiet" size="sm" asChild>
                        <Link href={`/projects/${item.id}`}>{t("viewCta")}</Link>
                      </Button>
                      {item.owner.id !== userId ?
                        <ProjectLeaveButton projectId={item.id} size="sm" />
                      : null}
                    </div>
                  </RowFooter>
                }
              >
                <RowText>{item.summary}</RowText>
                {item.newContributors.some((person) => person.id === userId) ?
                  <RowText className="text-muted-foreground" data-testid="project-item-unconfirmed">
                    {t("unconfirmed", { name: item.owner.displayName })}
                  </RowText>
                : null}
              </Row>
            </li>
          ))}
        </Rows>
      }
    </Page>
  );
}
