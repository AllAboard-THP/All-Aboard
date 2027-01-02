import type { Mission } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import {
  Node,
  Row,
  RowFooter,
  RowMeta,
  RowText,
  RowTitle,
} from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { NewMissionLabel } from "@/components/features/new-missions";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { excerpt } from "@/lib/excerpt";
import { formatDate } from "@/lib/format-datetime";
import { shownApplicationStatus } from "@/lib/mission-application-status";
import { missionPlace } from "@/lib/mission-place";

/** One mission in the `/missions` list. */
export async function MissionCard({ mission }: { mission: Mission }) {
  const t = await getTranslations("missions");
  const locale = (await getLocale()) as AppLocale;
  const place = missionPlace(t, mission);
  const reason = mission.applicationsClosedReason;
  /** Open, but nobody can apply: "Open" alone would mislead. */
  const state =
    reason === "ended" || reason === "full" || reason === "deadline" ? t(`closedState.${reason}`)
    : mission.status !== "open" ? t(`status.${mission.status}`)
    : null;

  return (
    <Row
      as="article"
      data-testid="mission-card"
      node={<Node on={mission.status === "completed"} />}
      status={
        state || mission.viewerApplication ?
          <>
            {state ? <span data-testid="mission-card-state">{state}</span> : null}
            {mission.viewerApplication ?
              <Badge variant="info" data-testid="mission-card-applied">
                {t(
                  `applicationStatus.${shownApplicationStatus(mission, mission.viewerApplication.status)}`,
                )}
              </Badge>
            : null}
          </>
        : undefined
      }
      head={
        <RowMeta className="mb-1">
          {/* Always rendered: it keeps its label when the server stops sending `isNew`. */}
          <NewMissionLabel missionId={mission.id} />
          <b>{t(`kind.${mission.kind}`)}</b>
          {mission.skills.length > 0 ?
            <span>{mission.skills.map((skill) => skill.label).join(", ")}</span>
          : null}
        </RowMeta>
      }
      footer={
        <RowFooter
          meta={
            <>
              <Link href={`/users/${mission.author.id}`} className="text-copy">
                {mission.author.displayName}
              </Link>
              {place ? <span>{place}</span> : null}
              <span>
                {t("places", { accepted: mission.acceptedCount, places: mission.places })}
              </span>
              {mission.compensation ? <span>{mission.compensation}</span> : null}
              {mission.applyBy && mission.applicationsOpen ?
                <span>{t("applyBy", { date: formatDate(mission.applyBy, locale) })}</span>
              : null}
            </>
          }
        />
      }
    >
      <RowTitle>
        <Link href={`/missions/${mission.id}`}>{typesetTitle(mission.title)}</Link>
      </RowTitle>
      <RowText className="line-clamp-2">{excerpt(mission.description, 200)}</RowText>
    </Row>
  );
}
