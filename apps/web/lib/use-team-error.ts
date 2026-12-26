"use client";

import { useTranslations } from "next-intl";

import { ApiRequestError, mapApiError } from "@/lib/map-api-error";

/** Text of a refused team action. `rate_limited` and `blocked` read differently in the chat and on +1s. */
export function useTeamError(error: unknown): string | null {
  const t = useTranslations("projects.team");
  const tErrors = useTranslations("errors");
  if (!error) return null;
  if (!(error instanceof ApiRequestError)) return tErrors("unknown");
  if (error.code === "rate_limited") return t("dailyLimit");
  if (error.code === "blocked") return t("blocked");
  return tErrors(mapApiError({ status: error.status, body: { error: error.code } }));
}
