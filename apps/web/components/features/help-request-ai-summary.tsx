"use client";

import { useQuery } from "@tanstack/react-query";
import type { HelpRequestDetailResponse } from "@allaboard/types";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@allaboard/ui/components/card";

type Props = {
  requestId: string;
  status?: string;
  initialAiSummary?: string;
};

/** The worker runs every 5 s. Past this, it is off: stop announcing a summary. */
const SUMMARY_WAIT_MS = 30_000;

async function fetchDetail(id: string): Promise<HelpRequestDetailResponse> {
  const res = await fetch(`/api/help-requests/${encodeURIComponent(id)}`, {
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error(`Detail ${res.status}`);
  }
  return (await res.json()) as HelpRequestDetailResponse;
}

export function HelpRequestAiSummary({
  requestId,
  status,
  initialAiSummary,
}: Props) {
  const t = useTranslations("helpRequest");
  const isResolved = status === "resolved";
  const hasSummary = Boolean(initialAiSummary?.trim());
  // Only the reader who has just resolved the request waits for its summary. An
  // older request without one will not get it.
  const [openedUnresolved] = useState(!isResolved);
  const [gaveUp, setGaveUp] = useState(false);
  const awaited = openedUnresolved && isResolved && !hasSummary && !gaveUp;

  useEffect(() => {
    if (!awaited) return;
    const timer = setTimeout(() => setGaveUp(true), SUMMARY_WAIT_MS);
    return () => clearTimeout(timer);
  }, [awaited]);

  const q = useQuery({
    queryKey: ["help-request-ai-summary", requestId],
    queryFn: () => fetchDetail(requestId),
    enabled: awaited,
    refetchInterval: (query) => {
      const summary = query.state.data?.item.aiSummary?.trim();
      return summary ? false : 3_000;
    },
    refetchIntervalInBackground: true,
    staleTime: 0,
  });

  if (!isResolved) {
    return null;
  }

  const aiSummary = initialAiSummary?.trim() || q.data?.item.aiSummary?.trim();

  if (!aiSummary) {
    if (!awaited) return null;
    return (
      <Card data-testid="help-request-ai-summary-pending">
        <CardHeader>
          <CardTitle className="text-subheading">{t("aiSummaryTitle")}</CardTitle>
          <CardDescription>{t("aiSummaryPending")}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="surface-card--arrival" data-testid="help-request-ai-summary">
      <CardHeader>
        <CardTitle className="text-subheading">{t("aiSummaryTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="m-0 leading-[1.65] whitespace-pre-wrap text-copy">
          {aiSummary}
        </p>
      </CardContent>
    </Card>
  );
}
