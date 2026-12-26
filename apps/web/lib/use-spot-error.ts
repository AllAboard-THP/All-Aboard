"use client";

import { useTranslations } from "next-intl";

import { ApiRequestError } from "@/lib/map-api-error";
import { useTeamError } from "@/lib/use-team-error";

/** Codes that read differently here than on missions, in the chat or on the team page. */
const CODES = [
  "already_applied",
  "already_contributor",
  "already_invited",
  "application_declined",
  "application_not_found",
  "application_not_pending",
  "blocked",
  "content_rejected",
  "spot_filled",
  "spot_not_found",
  "spot_not_open",
  "team_full",
  "too_many_spots",
] as const;

/** Text of a refused action on a spot. `limit`: which daily limit the action counts for. */
export function useSpotError(error: unknown, limit: "spots" | "applications"): string | null {
  const t = useTranslations("projects.spots.error");
  const other = useTeamError(error);
  if (error instanceof ApiRequestError) {
    if (error.code === "rate_limited") return t(`limit_${limit}`);
    const code = CODES.find((one) => one === error.code);
    if (code) return t(code);
  }
  return other;
}
