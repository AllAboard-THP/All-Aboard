import type { UserResourceScoreResponse } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Panel, PanelNote } from "@allaboard/ui/components/panel";
import { cn } from "@allaboard/ui/lib/utils";

type Props = {
  score: UserResourceScoreResponse;
};

/** "Resources: +X / -Y" on the public profile (resource-votes.md, Reputation). */
export async function UserResourceScoreCard({ score }: Props) {
  const t = await getTranslations("profile.public.resourceScore");
  return (
    <Panel
      data-testid="user-resource-score"
      title={t("title")}
      description={t("description", { count: score.resources })}
    >
      {score.up + score.down === 0 ? (
        <PanelNote data-testid="user-resource-score-value">{t("empty")}</PanelNote>
      ) : (
        <p
          className={cn(
            "m-0 px-(--gutter) py-5 text-lg font-[600] tabular-nums",
            score.up > 0 ? "text-honey" : "text-muted-foreground",
          )}
          data-testid="user-resource-score-value"
        >
          {t("value", { up: score.up, down: score.down })}
        </p>
      )}
    </Panel>
  );
}
