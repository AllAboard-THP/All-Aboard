"use client";

import { useTranslations } from "next-intl";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { Badge } from "@allaboard/ui/components/badge";

import { useRouter } from "@/i18n/navigation";
import { markMissionAlertsSeen } from "@/lib/mission-client";

const NewMissionIds = createContext<ReadonlySet<string>>(new Set());

type Props = {
  /** Missions of the list that match an alert, not seen before this visit. */
  ids: string[];
  /** All of them, the ones a filter hides included. */
  count: number;
  children: ReactNode;
};

/**
 * Opening the list takes the alerts off the sidebar count (missions.md, slice 8).
 * The labels stay while the page is open, although the server no longer sends them.
 */
export function NewMissions({ ids, count, children }: Props) {
  const router = useRouter();
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set(ids));
  if (ids.some((id) => !kept.has(id))) setKept(new Set([...kept, ...ids]));

  useEffect(() => {
    if (count === 0) return;
    markMissionAlertsSeen()
      .then(() => router.refresh())
      .catch(() => {
        /* counted until the next visit */
      });
  }, [count, router]);

  return <NewMissionIds.Provider value={kept}>{children}</NewMissionIds.Provider>;
}

export function NewMissionLabel({ missionId }: { missionId: string }) {
  const t = useTranslations("missions.alerts");
  if (!useContext(NewMissionIds).has(missionId)) return null;
  return (
    <Badge variant="info" data-testid="mission-new">
      {t("new")}
    </Badge>
  );
}
