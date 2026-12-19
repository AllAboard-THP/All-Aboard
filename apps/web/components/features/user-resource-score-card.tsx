import type { UserResourceScoreResponse } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@allaboard/ui/components/card";

type Props = {
  score: UserResourceScoreResponse;
};

/** "Resources: +X / -Y" on the public profile (resource-votes.md, Reputation). */
export async function UserResourceScoreCard({ score }: Props) {
  const t = await getTranslations("profile.public.resourceScore");
  return (
    <Card className="mb-6" data-testid="user-resource-score">
      <CardHeader>
        <CardTitle className="text-lg">{t("title")}</CardTitle>
        <CardDescription>
          {t("description", { count: score.resources })}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <p className="m-0 text-base font-medium" data-testid="user-resource-score-value">
          {t("value", { up: score.up, down: score.down })}
        </p>
      </CardContent>
    </Card>
  );
}
