"use client";

import { useEffect } from "react";

import { useRouter } from "@/i18n/navigation";
import { markMissionAnswersSeen } from "@/lib/mission-client";

/** The answers are on screen: takes them off the sidebar count (missions.md, slice 5). */
export function MissionAnswersSeen() {
  const router = useRouter();
  useEffect(() => {
    markMissionAnswersSeen()
      .then(() => router.refresh())
      .catch(() => {
        /* counted until the next visit */
      });
  }, [router]);
  return null;
}
