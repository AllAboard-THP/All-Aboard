import type { Project, ProjectSpot } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Panel } from "@allaboard/ui/components/panel";
import { Row, RowMeta, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { ProjectApplicationWithdraw } from "@/components/features/project-application-withdraw";
import { ProjectApplyDialog } from "@/components/features/project-apply-dialog";
import { Link } from "@/i18n/navigation";

type Props = {
  project: Project;
  spots: ProjectSpot[];
  signedIn: boolean;
  isOwner: boolean;
  /** Neither on the team nor invited: the invitation is answered instead. */
  canApply: boolean;
};

/** Project page, public: who the project looks for (projects.md, slice 16). */
export async function ProjectOpenSpots({ project, spots, signedIn, isOwner, canApply }: Props) {
  const t = await getTranslations("projects.spots");

  function action(spot: ProjectSpot) {
    if (!signedIn) {
      return (
        <Link
          href={`/login?returnTo=${encodeURIComponent(`/projects/${project.id}`)}`}
          className="link text-sm"
          data-testid="project-spot-sign-in"
        >
          {t("signInToApply")}
        </Link>
      );
    }
    if (!canApply || spot.viewerApplication === "declined") return null;
    if (spot.viewerApplication === "pending") {
      return (
        <ProjectApplicationWithdraw
          projectId={project.id}
          spotId={spot.id}
          spotTitle={spot.title}
        />
      );
    }
    return (
      <ProjectApplyDialog
        projectId={project.id}
        spot={spot}
        ownerName={project.owner.displayName}
        hasVoted={project.viewerHasVoted ?? false}
      />
    );
  }

  return (
    <Panel
      title={t("title")}
      actions={
        isOwner ?
          <Link href={`/projects/${project.id}/team`} className="link text-sm">
            {t("manage")}
          </Link>
        : undefined
      }
      data-testid="project-open-spots"
    >
      <Rows bare>
        {spots.map((spot) => (
          <li key={spot.id}>
            <Row
              data-testid="project-open-spot"
              head={<RowTitle as="h3">{typesetTitle(spot.title)}</RowTitle>}
              status={
                canApply && spot.viewerApplication ?
                  <Badge variant={spot.viewerApplication === "pending" ? "info" : "outline"}>
                    {t(spot.viewerApplication === "pending" ? "applied" : "answer.declined")}
                  </Badge>
                : undefined
              }
              footer={action(spot)}
            >
              <RowText className="whitespace-pre-line">{spot.description}</RowText>
              {spot.skills.length > 0 ?
                <RowMeta className="mt-1.5">
                  {t("wanted", { skills: spot.skills.map((skill) => skill.label).join(", ") })}
                </RowMeta>
              : null}
            </Row>
          </li>
        ))}
      </Rows>
    </Panel>
  );
}
