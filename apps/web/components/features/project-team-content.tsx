import type {
  ConversationInboxItem,
  MissionPerson,
  Project,
  ProjectTeamMemberStatus,
  ProjectTeamResponse,
} from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Card, CardContent } from "@allaboard/ui/components/card";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Panel } from "@allaboard/ui/components/panel";
import { Node, Row, RowMeta, Rows, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { ProjectInviteForm } from "@/components/features/project-invite-form";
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
};

const STATUS_VARIANT: Record<ProjectTeamMemberStatus, "default" | "info" | "outline"> = {
  accepted: "default",
  pending: "info",
  expired: "outline",
  declined: "outline",
  left: "outline",
};

/** `/projects/[id]/team`: co-contributors and invitations, owner or admin (projects.md, slice 9). */
export async function ProjectTeamContent({ project, team, conversations, isOwner }: Props) {
  const t = await getTranslations("projects.team");
  const locale = (await getLocale()) as AppLocale;
  // Someone who declined, left or is already there cannot be picked; an expired invitation can.
  const listed = new Set(
    team.items.filter((item) => item.status !== "expired").map((item) => item.person.id),
  );
  const candidates = conversations
    .filter((item) => item.canSend !== false && !listed.has(item.otherParticipant.id))
    .map((item) => ({
      id: item.otherParticipant.id,
      name: item.otherParticipant.displayName,
      conversationId: item.id,
    }));
  const free = team.seats.max - team.seats.taken;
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
                node={<Node on={item.status === "accepted"} />}
                head={name(item.person)}
                status={
                  item.status === "accepted" ? undefined : (
                    <Badge variant={STATUS_VARIANT[item.status]}>{t(`status.${item.status}`)}</Badge>
                  )
                }
                footer={
                  item.status === "accepted" || item.status === "pending" ?
                    <div className="flex justify-end">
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
                <RowMeta>
                  {item.status === "accepted" ?
                    t("contributor")
                  : t("invitedOn", { date: formatDate(item.invitedAt, locale) })}
                </RowMeta>
              </Row>
            </li>
          ))}
        </Rows>
      </Panel>
    </Page>
  );
}
