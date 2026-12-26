import type { OwnedProjectSpot, ProjectTeamResponse, Skill } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Panel } from "@allaboard/ui/components/panel";
import { Row, RowMeta, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { ProjectApplicationAnswer } from "@/components/features/project-application-answer";
import { ProjectSpotDialog } from "@/components/features/project-spot-dialog";
import { ProjectSpotStatusButton } from "@/components/features/project-spot-status-button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";

/** Same limit as the API. */
const SPOTS_MAX = 3;

type Props = {
  projectId: string;
  spots: OwnedProjectSpot[];
  seats: ProjectTeamResponse["seats"];
  skills: Skill[];
};

/** Team page, owner only: spots, and who applied to them (projects.md, slice 16). */
export async function ProjectSpotsPanel({ projectId, spots, seats, skills }: Props) {
  const t = await getTranslations("projects.spots");
  const locale = (await getLocale()) as AppLocale;
  const open = spots.filter((spot) => spot.state === "open").length;
  const free = seats.max - seats.taken;
  const waiting = spots.reduce((sum, spot) => sum + spot.applications.length, 0);
  const note =
    free <= 0 ?
      open > 0 ? t("hiddenFull")
      : t("noSeat")
    : open >= SPOTS_MAX ? t("maxOpen", { max: SPOTS_MAX })
    : free <= open ? t("seatsForOpen")
    : null;

  return (
    <Panel
      title={t("title")}
      status={waiting > 0 ? t("waiting", { count: waiting }) : undefined}
      data-testid="project-spots"
    >
      <div className="flex flex-col items-start gap-3 px-(--gutter) py-5">
        <p className="m-0 max-w-[38rem] text-sm leading-relaxed text-copy">{t("intro")}</p>
        {note ?
          <p className="m-0 max-w-[38rem] text-sm leading-relaxed text-muted-foreground">{note}</p>
        : <ProjectSpotDialog projectId={projectId} skills={skills} />}
      </div>
      {spots.length > 0 ?
        <Rows bare className="inset-rule">
          {spots.map((spot) => (
            <li key={spot.id}>
              <Row
                data-testid="project-spot"
                head={<RowTitle as="h3">{typesetTitle(spot.title)}</RowTitle>}
                status={
                  spot.state === "open" ? undefined : (
                    <Badge variant="outline">{t(`state.${spot.state}`)}</Badge>
                  )
                }
                footer={
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <ProjectSpotDialog projectId={projectId} skills={skills} spot={spot} />
                    {spot.state === "open" ? null : (
                      <ProjectSpotStatusButton projectId={projectId} spot={spot} status="open" />
                    )}
                    {spot.state === "closed" ? null : (
                      <ProjectSpotStatusButton projectId={projectId} spot={spot} status="closed" />
                    )}
                  </div>
                }
              >
                <RowText>{spot.description}</RowText>
                <RowMeta className="facts mt-1.5 gap-x-0">
                  <span>{t("openedOn", { date: formatDate(spot.openedAt, locale) })}</span>
                  {spot.skills.length > 0 ?
                    <span>{spot.skills.map((skill) => skill.label).join(", ")}</span>
                  : null}
                </RowMeta>
                {spot.applications.length > 0 ?
                  <ul className="mt-4 mb-1 flex list-none flex-col gap-5 border-l border-border p-0 pl-4">
                    {spot.applications.map((application) => (
                      <li key={application.id} data-testid="project-application">
                        <p className="m-0 text-sm">
                          <Link
                            href={`/users/${application.applicant.id}`}
                            className="link-quiet font-[500]"
                          >
                            {application.applicant.displayName}
                          </Link>{" "}
                          <span className="text-meta text-muted-foreground">
                            {t("appliedOn", { date: formatDate(application.appliedAt, locale) })}
                          </span>
                        </p>
                        <p className="mt-1 mb-2.5 max-w-[38rem] text-sm leading-relaxed break-words whitespace-pre-line text-copy">
                          {application.message}
                        </p>
                        <ProjectApplicationAnswer projectId={projectId} application={application} />
                      </li>
                    ))}
                  </ul>
                : null}
              </Row>
            </li>
          ))}
        </Rows>
      : null}
    </Panel>
  );
}
