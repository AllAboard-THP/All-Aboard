import type {
  ConversationInboxItem,
  MissionPerson,
  OwnedProjectSpot,
  Project,
  ProjectTeamMemberStatus,
  ProjectTeamResponse,
  Skill,
} from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Card, CardContent } from "@allaboard/ui/components/card";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Panel } from "@allaboard/ui/components/panel";
import { Node, Row, RowMeta, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { ProjectConfirmButton } from "@/components/features/project-confirm-button";
import { ProjectInviteForm } from "@/components/features/project-invite-form";
import { ProjectSpotsPanel } from "@/components/features/project-spots-panel";
import { ProjectTeamRemoveButton } from "@/components/features/project-team-remove-button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";

type Props = {
  project: Project;
  team: ProjectTeamResponse;
  /** The owner's conversations. Empty for an admin, who cannot invite. */
  conversations: ConversationInboxItem[];
  isOwner: boolean;
  /** Null for an admin, or when the API does not know spots yet. */
  spots: OwnedProjectSpot[] | null;
  /** The catalogue, for the skills a spot wants. */
  skills: Skill[];
};

const STATUS_VARIANT: Record<ProjectTeamMemberStatus, "default" | "info" | "outline"> = {
  accepted: "default",
  pending: "info",
  expired: "outline",
  declined: "outline",
  left: "outline",
};

/** `/projects/[id]/team`: spots, co-contributors and invitations (projects.md, slices 9 and 16). */
export async function ProjectTeamContent({
  project,
  team,
  conversations,
  isOwner,
  spots,
  skills,
}: Props) {
  const t = await getTranslations("projects.team");
  const tRepo = await getTranslations("projects.repo");
  const locale = (await getLocale()) as AppLocale;
  // Someone who declined, left or is already there cannot be picked; an expired invitation can.
  const listed = new Set(
    team.items.filter((item) => item.status !== "expired").map((item) => item.person.id),
  );
  const candidates = conversations
    .filter(
      (item) =>
        // Someone whose message request still waits is not a contact yet.
        item.canSend !== false &&
        item.requestState !== "pending" &&
        !listed.has(item.otherParticipant.id),
    )
    .map((item) => ({
      id: item.otherParticipant.id,
      name: item.otherParticipant.displayName,
      conversationId: item.id,
    }));
  const free = team.seats.max - team.seats.taken;
  const spotsPanel =
    spots ?
      <ProjectSpotsPanel
        projectId={project.id}
        spots={spots}
        seats={team.seats}
        skills={skills}
      />
    : null;
  // Applications come first: it is what the count in the sidebar leads to.
  const someoneWaits = spots?.some((spot) => spot.applications.length > 0) ?? false;
  const name = (person: MissionPerson) => (
    <RowTitle as="h3">
      <Link href={`/users/${person.id}`}>{person.displayName}</Link>
    </RowTitle>
  );

  return (
    <Page>
      <PageHeader
        back={<Link href={`/projects/${project.id}`}>{typesetTitle(project.title)}</Link>}
        title={t("title")}
        description={t("description")}
      />

      {someoneWaits ? spotsPanel : null}

      {isOwner ?
        <Card>
          <CardContent>
            <h2 className="text-heading mt-0 mb-4 text-foreground">{t("inviteTitle")}</h2>
            {free > 0 ?
              <ProjectInviteForm projectId={project.id} candidates={candidates} />
            : <p className="m-0 text-sm leading-relaxed text-muted-foreground" data-testid="project-team-full">
                {t("full", { max: team.seats.max })}
              </p>
            }
          </CardContent>
        </Card>
      : null}

      {someoneWaits ? null : spotsPanel}

      <Panel
        title={t("membersTitle")}
        status={t("seats", { taken: team.seats.taken, max: team.seats.max })}
        data-testid="project-team"
      >
        <Rows bare>
          <li>
            <Row node={<Node on />} head={name(project.owner)}>
              <RowMeta>{t("owner")}</RowMeta>
            </Row>
          </li>
          {team.items.map((item) => (
            <li key={item.person.id}>
              <Row
                data-testid="project-team-member"
                node={<Node on={item.status === "accepted" && item.confirmed !== false} />}
                head={name(item.person)}
                status={
                  item.status !== "accepted" ?
                    <Badge variant={STATUS_VARIANT[item.status]}>{t(`status.${item.status}`)}</Badge>
                  : item.confirmed === false ?
                    <Badge variant="info">{t("justJoined")}</Badge>
                  : undefined
                }
                footer={
                  item.status === "accepted" || item.status === "pending" ?
                    <div className="flex flex-wrap items-start justify-end gap-x-3 gap-y-2">
                      {isOwner && item.confirmed === false ?
                        <ProjectConfirmButton
                          projectId={project.id}
                          userId={item.person.id}
                          name={item.person.displayName}
                        />
                      : null}
                      <ProjectTeamRemoveButton
                        projectId={project.id}
                        userId={item.person.id}
                        name={item.person.displayName}
                        invitation={item.status === "pending"}
                      />
                    </div>
                  : undefined
                }
              >
                <RowMeta className="facts gap-x-0">
                  {item.status === "accepted" ?
                    <span>{t("contributor")}</span>
                    // Someone who left may never have been invited.
                  : item.status === "left" ?
                    null
                  : <span>{t("invitedOn", { date: formatDate(item.invitedAt, locale) })}</span>}
                  {item.repoProof ?
                    <span>
                      {tRepo(`note.${item.repoProof.kind}`, { count: item.repoProof.commitCount ?? 1 })}
                    </span>
                  : null}
                </RowMeta>
                {item.confirmed === false ?
                  <RowText>{t("unconfirmed")}</RowText>
                : null}
                {item.confirmed === false && item.application ?
                  <RowText className="whitespace-pre-line text-muted-foreground">
                    {t("applicationFor", { title: item.application.spotTitle })}{" "}
                    {item.application.message}
                  </RowText>
                : null}
              </Row>
            </li>
          ))}
        </Rows>
      </Panel>
    </Page>
  );
}
