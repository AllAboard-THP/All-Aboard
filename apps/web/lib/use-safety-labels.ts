"use client";

import { useTranslations } from "next-intl";

import type { ChatSafetyLabels } from "@allaboard/ui/patterns/chat-safety";

/** Texts of report and block, in a conversation and on a profile. */
export function useSafetyLabels(name: string): ChatSafetyLabels {
  const t = useTranslations("messages");
  return {
    messageActions: t("safetyMessageActions"),
    conversationActions: t("safetyConversationActions"),
    deleteMessage: t("safetyDelete"),
    reportMessage: t("safetyReport"),
    reportPerson: t("safetyReportPerson", { name }),
    block: t("safetyBlock", { name }),
    unblock: t("safetyUnblock", { name }),
    deleteTitle: t("safetyDeleteTitle"),
    deleteDescription: t("safetyDeleteDescription"),
    deleteConfirm: t("safetyDeleteConfirm"),
    cancel: t("safetyCancel"),
    reportMessageTitle: t("safetyReportMessageTitle"),
    reportPersonTitle: t("safetyReportPersonTitle", { name }),
    reportDescription: t("safetyReportDescription"),
    reportPersonDescription: t("safetyReportPersonDescription"),
    reasonLegend: t("safetyReasonLegend"),
    reasons: {
      spam: t("safetyReasonSpam"),
      harassment: t("safetyReasonHarassment"),
      inappropriate: t("safetyReasonInappropriate"),
      other: t("safetyReasonOther"),
    },
    detailsLabel: t("safetyDetailsLabel"),
    detailsPlaceholder: t("safetyDetailsPlaceholder"),
    alsoBlock: t("safetyAlsoBlock", { name }),
    reportSubmit: t("safetyReportSubmit"),
    reportSent: t("safetyReportSent"),
    blockedByMe: t("safetyBlockedByMe", { name }),
    blockedByOther: t("safetyBlockedByOther"),
  };
}
