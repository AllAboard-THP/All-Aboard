import type { Mission } from "@allaboard/types";
import { useLocale, useTranslations } from "next-intl";

import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";

/** Why this mission takes no application (missions.md, slice 2). */
export function useMissionClosedReason(mission: Mission): string {
  const t = useTranslations("missions");
  const locale = useLocale() as AppLocale;
  const reason = mission.applicationsClosedReason;
  if (reason === "ended" && mission.endsAt) {
    return t("closedReason.ended", { date: formatDate(mission.endsAt, locale) });
  }
  if (reason === "full" || reason === "started") return t(`closedReason.${reason}`);
  return t("applicationsClosed");
}
