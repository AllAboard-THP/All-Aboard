import type { ExperienceCertification } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Panel, PanelNote } from "@allaboard/ui/components/panel";
import { Node, Row, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";
import { certificationProofUrl } from "@/lib/intuition-proof";

type Props = {
  items: ExperienceCertification[];
  isOwnProfile: boolean;
};

/** Profile "Experience" card: missions validated by their author (ADR 0010). */
export async function UserExperiencesCard({ items, isOwnProfile }: Props) {
  const t = await getTranslations("profile.public.experiences");
  const tMissions = await getTranslations("missions");
  const locale = (await getLocale()) as AppLocale;
  const hasProof = items.some((item) => Boolean(item.proof));

  return (
    <Panel title={t("title")} description={t("description")} data-testid="user-experiences">
      {items.length === 0 ?
        <PanelNote>{isOwnProfile ? t("emptyOwn") : t("empty")}</PanelNote>
      : <Rows bare>
          {items.map((item) => {
            const proofUrl = item.proof ? certificationProofUrl(item.proof) : null;
            return (
              <li key={item.id}>
                <Row
                  data-testid="experience-item"
                  node={<Node on color="var(--honey)" />}
                  status={<Badge variant="honey">{tMissions(`kind.${item.mission.kind}`)}</Badge>}
                  head={
                    <RowTitle as="h3">
                      {item.mission.hidden ?
                        <span className="text-muted-foreground">{t("hiddenMission")}</span>
                      : <Link href={`/missions/${item.mission.id}`}>
                          {typesetTitle(item.mission.title)}
                        </Link>
                      }
                    </RowTitle>
                  }
                >
                  <p className="mt-1 mb-0 text-sm text-muted-foreground">
                    {t.rich("validatedBy", {
                      date: formatDate(item.createdAt, locale),
                      mentor: () => (
                        <Link href={`/users/${item.attester.id}`} className="link">
                          {item.attester.displayName}
                        </Link>
                      ),
                    })}
                  </p>
                  {item.comment ?
                    <RowText>{item.comment}</RowText>
                  : null}
                  {item.deliverableUrl || item.proof ?
                    <p className="mt-2 mb-0 flex flex-wrap gap-4 text-sm">
                      {item.deliverableUrl ?
                        <a
                          href={item.deliverableUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="link"
                        >
                          {t("deliverable")}
                        </a>
                      : null}
                      {item.proof ?
                        proofUrl ?
                          <a
                            href={proofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="link"
                            data-testid="experience-proof-link"
                          >
                            {t("proofLink")}
                          </a>
                        : <span className="text-muted-foreground">{t("proofPublished")}</span>
                      : null}
                    </p>
                  : null}
                </Row>
              </li>
            );
          })}
        </Rows>
      }
      {hasProof ?
        <PanelNote className="inset-rule text-meta">{t("proofNote")}</PanelNote>
      : null}
    </Panel>
  );
}
