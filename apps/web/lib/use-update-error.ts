"use client";

import { useTranslations } from "next-intl";

import { ApiRequestError } from "@/lib/map-api-error";
import { useTeamError } from "@/lib/use-team-error";

/** Codes that read differently here than elsewhere. */
const CODES = ["content_rejected", "forbidden", "rate_limited", "update_not_found"] as const;

/** Text of a refused action on an update (projects.md, slice 19). */
export function useUpdateError(error: unknown): string | null {
  const t = useTranslations("projects.updates.error");
  const other = useTeamError(error);
  const code = error instanceof ApiRequestError ? CODES.find((one) => one === error.code) : null;
  return code ? t(code) : other;
}
