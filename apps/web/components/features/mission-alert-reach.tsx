"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { fetchMissionAlertReach } from "@/lib/mission-client";

/** Under the skills of a new mission: how many members have an alert for them (slice 8). */
export function MissionAlertReach({ skillIds }: { skillIds: string[] }) {
  const t = useTranslations("missions.alerts");
  const wanted = [...skillIds].sort();
  const { data } = useQuery({
    queryKey: ["mission-alert-reach", wanted],
    queryFn: () => fetchMissionAlertReach(wanted),
    enabled: wanted.length > 0,
    staleTime: 60_000,
    retry: false,
  });
  // Few of them, or no answer: nothing to say.
  if (wanted.length === 0 || data?.members === undefined) return null;
  return (
    <p className="m-0 text-sm text-copy" role="status" data-testid="mission-alert-reach">
      {t("reach", { count: data.members })}
    </p>
  );
}
