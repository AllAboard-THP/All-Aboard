"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";

import { ApiRequestError } from "@/lib/map-api-error";
import {
  fetchMemberSigningSummary,
  MEMBER_SIGNING_PREPARE_KEY,
  MEMBER_SIGNING_QUERY_KEY,
  msUntilRefresh,
  prepareMemberOperation,
  signMemberOperation,
} from "@/lib/member-signing-client";

type SignState = "idle" | "signing" | "sent" | "error";

/** Errors that mean "build the operation again", not "something broke". */
const STALE_CODES = new Set(["operation_stale", "operation_expired", "operation_not_pending"]);

/**
 * "Sign on Intuition" (ADR 0011 §3): the member's pending attestations count
 * in the app already; this signs them on-chain, all in one passkey prompt.
 *
 * The operation is prepared as soon as something is pending, before the
 * click, so the click goes straight to the passkey (Safari only shows the
 * prompt inside the user gesture). A cancelled prompt changes nothing: the
 * rows stay "not signed yet".
 */
export function MemberSigningPrompt() {
  const t = useTranslations("memberSigning");
  const queryClient = useQueryClient();
  const [state, setState] = useState<SignState>("idle");

  const summary = useQuery({
    queryKey: MEMBER_SIGNING_QUERY_KEY,
    queryFn: fetchMemberSigningSummary,
    // While operations are on their way, watch them land.
    refetchInterval: (query) => ((query.state.data?.submitted ?? 0) > 0 ? 4_000 : false),
  });
  const pending = summary.data?.enabled ? summary.data.pending : 0;

  const prepared = useQuery({
    queryKey: MEMBER_SIGNING_PREPARE_KEY,
    queryFn: prepareMemberOperation,
    enabled: pending > 0,
    retry: false,
    // The sponsorship window is short: rebuild before it ends.
    refetchInterval: (query) => {
      const data = query.state.data;
      return data?.status === "ready" ? Math.max(msUntilRefresh(data.operation.validUntil), 5_000) : false;
    },
    refetchOnWindowFocus: true,
  });

  const submitted = summary.data?.submitted ?? 0;
  if (!summary.data?.enabled || (pending === 0 && submitted === 0 && state !== "sent")) {
    return null;
  }

  const ready = prepared.data?.status === "ready" ? prepared.data : null;

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: MEMBER_SIGNING_QUERY_KEY, exact: true }),
      queryClient.invalidateQueries({ queryKey: MEMBER_SIGNING_PREPARE_KEY }),
    ]);

  const onSign = () => {
    if (!ready || state === "signing") return;
    setState("signing");
    // Called synchronously from the click: no await before the passkey prompt.
    signMemberOperation(ready).then(
      () => {
        setState("sent");
        void refresh();
      },
      (error: unknown) => {
        if (error instanceof Error && error.name === "NotAllowedError") {
          // Prompt cancelled or timed out: still "not signed yet".
          setState("idle");
          return;
        }
        setState(error instanceof ApiRequestError && STALE_CODES.has(error.code) ? "idle" : "error");
        void refresh();
      },
    );
  };

  return (
    <div
      className="grid gap-2 rounded-md border border-border p-3 text-sm"
      data-testid="member-signing-prompt"
    >
      {pending > 0 ?
        <p className="m-0" data-testid="member-signing-pending">
          {t("pending", { count: pending })}
        </p>
      : null}
      {submitted > 0 ?
        <p className="m-0 text-muted-foreground" data-testid="member-signing-submitted">
          {t("submitted", { count: submitted })}
        </p>
      : null}
      {state === "sent" && pending === 0 && submitted === 0 ?
        <p className="m-0 text-muted-foreground" data-testid="member-signing-done">
          {t("done")}
        </p>
      : null}
      {prepared.data?.status === "needs_passkey" ?
        <p className="m-0 text-muted-foreground" data-testid="member-signing-needs-passkey">
          {t("needsPasskey")}
        </p>
      : null}
      {prepared.data?.status === "nothing_to_sign" ?
        <p className="m-0 text-muted-foreground" data-testid="member-signing-waiting">
          {t("waiting")}
        </p>
      : null}
      {state === "error" || prepared.isError ?
        <p className="m-0 text-destructive" role="alert">
          {t("error")}
        </p>
      : null}
      {pending > 0 && prepared.data?.status !== "needs_passkey" && prepared.data?.status !== "nothing_to_sign" ?
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          disabled={!ready || state === "signing"}
          onClick={onSign}
          data-testid="member-signing-sign"
        >
          {state === "signing" ?
            t("signing")
          : ready ?
            t("sign", { count: ready.operation.count })
          : t("preparing")}
        </Button>
      : null}
    </div>
  );
}
