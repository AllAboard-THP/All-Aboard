import type { UserMissionsResponse } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Panel } from "@allaboard/ui/components/panel";
import { Node, Row, RowMeta, Rows, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { hasRecord, MissionRecordFacts } from "@/components/features/mission-record";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";

/** Profile "Missions posted" card (missions.md, slice 10). Nothing for someone who never posted. */
export async function UserMissionsCard({ record, items }: UserMissionsResponse) {
  const t = await getTranslations("missions");
  const locale = (await getLocale()) as AppLocale;
  if (items.length === 0 && !hasRecord(record)) return null;

  return (
    <Panel
      title={t("record.profileTitle")}
      description={hasRecord(record) ? <MissionRecordFacts record={record} /> : undefined}
      data-testid="user-missions"
    >
      <Rows bare>
        {items.map((mission) => (
          <li key={mission.id}>
            <Row
              data-testid="user-mission"
              node={<Node on={mission.status === "completed"} />}
              status={
                <Badge
                  variant={
                    mission.status === "in_progress" ? "info"
                    : mission.status === "completed" ? "outline"
                    : "default"
                  }
                >
                  {t(`status.${mission.status}`)}
                </Badge>
              }
              head={
                <RowTitle as="h3">
                  <Link href={`/missions/${mission.id}`}>{typesetTitle(mission.title)}</Link>
                </RowTitle>
              }
            >
              <RowMeta className="facts mt-1 gap-x-0">
                <span>{t(`kind.${mission.kind}`)}</span>
                <span>{t("record.postedOn", { date: formatDate(mission.createdAt, locale) })}</span>
              </RowMeta>
            </Row>
          </li>
        ))}
      </Rows>
    </Panel>
  );
}
