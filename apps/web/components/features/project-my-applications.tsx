import type { MyProjectApplication } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Panel } from "@allaboard/ui/components/panel";
import { Row, RowMeta, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { ProjectAnswersSeen } from "@/components/features/project-answers-seen";
import { ProjectApplicationWithdraw } from "@/components/features/project-application-withdraw";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";

const VARIANT: Record<MyProjectApplication["state"], "default" | "info" | "outline"> = {
  accepted: "default",
  pending: "info",
  expired: "outline",
  declined: "outline",
  filled: "outline",
  closed: "outline",
};

/** `/dashboard/projects`: the viewer's applications and their answers (projects.md, slice 16). */
export async function ProjectMyApplications({ items }: { items: MyProjectApplication[] }) {
  const t = await getTranslations("projects.spots");
  const locale = (await getLocale()) as AppLocale;

  return (
    <Panel title={t("mineTitle")} data-testid="my-project-applications">
      {items.some((item) => item.unseen) ?
        <ProjectAnswersSeen />
      : null}
      <Rows bare>
        {items.map((item) => (
          <li key={item.id}>
            <Row
              data-testid="my-project-application"
              head={
                <RowTitle as="h3">
                  <Link href={`/projects/${item.project.id}`}>{typesetTitle(item.project.title)}</Link>
                </RowTitle>
              }
              status={<Badge variant={VARIANT[item.state]}>{t(`answer.${item.state}`)}</Badge>}
              footer={
                item.state === "pending" ?
                  <ProjectApplicationWithdraw
                    projectId={item.project.id}
                    spotId={item.spot.id}
                    spotTitle={item.spot.title}
                  />
                : undefined
              }
            >
              <RowMeta className="facts mt-1 gap-x-0">
                <span>{item.spot.title}</span>
                <span>{t("sentOn", { date: formatDate(item.appliedAt, locale) })}</span>
              </RowMeta>
              {item.message ?
                <RowText className="whitespace-pre-line">{item.message}</RowText>
              : null}
              {item.state === "expired" ?
                <RowText>{t("expiredNote")}</RowText>
              : null}
            </Row>
          </li>
        ))}
      </Rows>
    </Panel>
  );
}
