import type { Mission, Skill } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Card, CardContent } from "@allaboard/ui/components/card";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";

import { MissionForm } from "@/components/features/mission-form";
import { Link } from "@/i18n/navigation";

type Props = {
  skills: Skill[];
  initial?: Mission;
  /** Fills a new mission with this one. */
  copyOf?: Mission;
};

/** Shell of `/missions/new` and `/missions/[id]/edit`. */
export async function MissionFormPage({ skills, initial, copyOf }: Props) {
  const t = await getTranslations("missions.form");
  const tMissions = await getTranslations("missions");
  return (
    <Page>
      <PageHeader
        back={
          <Link
            href={initial ? `/missions/${initial.id}` : "/missions"}
           
          >
            {tMissions("backToList")}
          </Link>
        }
        title={initial ? t("editTitle") : t("newTitle")}
        description={
          copyOf ? t("copyIntro", { title: copyOf.title }) : t("intro")
        }
      />
      <Card>
        <CardContent>
          <MissionForm skills={skills} initial={initial} copyOf={copyOf} />
        </CardContent>
      </Card>
    </Page>
  );
}
