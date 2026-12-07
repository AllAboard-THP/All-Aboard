"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Button } from "@allaboard/ui/components/button";

import { loadDeviceKey, type DeviceKey } from "@/lib/device-key";
import { ApiRequestError } from "@/lib/map-api-error";
import {
  approveDeviceKey,
  DEVICE_KEY_DRAFT_QUERY_KEY,
  draftDeviceKey,
  fetchMemberSigningSummary,
  fetchSessionKeys,
  MEMBER_SIGNING_PREPARE_KEY,
  MEMBER_SIGNING_QUERY_KEY,
  msUntilRefresh,
  prepareMemberOperation,
  SESSION_KEYS_QUERY_KEY,
  signMemberOperation,
  signWithDeviceKey,
} from "@/lib/member-signing-client";

type SignState = "idle" | "approving" | "signing" | "sent" | "passkey_only" | "error";

/**
 * Nothing signable yet (the operator has not created the term, or the
 * account waits for its top-up): try again this often.
 */
export const WAITING_RETRY_MS = 5_000;

/** Errors that mean "build it again", not "something broke". */
const STALE_CODES = new Set(["operation_stale", "operation_expired", "operation_not_pending"]);

function isCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === "NotAllowedError";
}

/**
 * "Sign on Intuition" (ADR 0011 §3, §3a). The member's pending attestations
 * already count in the app; this signs them on-chain.
 *
 * - This device has a valid session key: it signs on its own, no prompt.
 * - Otherwise one passkey prompt approves a new key for this device (30 days)
 *   and the pending rows are signed with it. The key is generated and
 *   registered before the click, so Safari keeps the prompt in the gesture.
 * - Rows a session key may not sign (mission validations) keep a passkey
 *   prompt of their own.
 * A cancelled prompt changes nothing: the rows stay "not signed yet".
 */
export function MemberSigningPrompt() {
  const t = useTranslations("memberSigning");
  const queryClient = useQueryClient();
  const [state, setState] = useState<SignState>("idle");
  /** `undefined` while IndexedDB is read. */
  const [deviceKey, setDeviceKey] = useState<DeviceKey | null | undefined>(undefined);
  const signing = useRef(false);
  /** Pending count of the last automatic attempt: try again when it changes. */
  const attemptedFor = useRef<number | null>(null);
  /** Bumped to run the automatic attempt again with the same pending count. */
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void loadDeviceKey().then((key) => {
      if (!cancelled) setDeviceKey(key);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const summary = useQuery({
    queryKey: MEMBER_SIGNING_QUERY_KEY,
    queryFn: fetchMemberSigningSummary,
    // While operations are on their way, watch them land.
    refetchInterval: (query) => ((query.state.data?.submitted ?? 0) > 0 ? 4_000 : false),
  });
  const pending = summary.data?.enabled ? summary.data.pending : 0;
  const submitted = summary.data?.submitted ?? 0;

  const keys = useQuery({
    queryKey: SESSION_KEYS_QUERY_KEY,
    queryFn: fetchSessionKeys,
    enabled: pending > 0,
  });
  const usableKey =
    deviceKey && keys.data?.items.some((item) => item.id === deviceKey.id && item.usable) ?
      deviceKey
    : null;
  const needsKey =
    pending > 0 && deviceKey !== undefined && keys.isSuccess && !usableKey && state !== "passkey_only";

  // Prepared before the click: generated here, registered, waiting for the passkey.
  const draft = useQuery({
    queryKey: DEVICE_KEY_DRAFT_QUERY_KEY,
    queryFn: () => draftDeviceKey(navigator.userAgent),
    enabled: needsKey,
    retry: false,
    staleTime: 30 * 60 * 1000,
  });

  // Rows only the passkey may sign, or nothing a key could sign yet.
  const passkeyOp = useQuery({
    queryKey: MEMBER_SIGNING_PREPARE_KEY,
    queryFn: () => prepareMemberOperation(),
    enabled: state === "passkey_only" && pending > 0,
    retry: false,
    refetchInterval: (query) => {
      const data = query.state.data;
      return data?.status === "ready" ?
          Math.max(msUntilRefresh(data.operation.validUntil), 5_000)
        : false;
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: MEMBER_SIGNING_QUERY_KEY });

  // No prompt: a valid key on this device signs whatever is pending.
  useEffect(() => {
    if (!usableKey || pending === 0 || signing.current || attemptedFor.current === pending) return;
    attemptedFor.current = pending;
    signing.current = true;
    setState("signing");
    signWithDeviceKey(usableKey)
      .then(
        (result) => {
          if (result.status === "key_unusable") {
            setDeviceKey(null);
            setState("idle");
          } else {
            setState(result.status === "signed" ? "sent" : "passkey_only");
          }
        },
        () => setState("error"),
      )
      .finally(() => {
        signing.current = false;
        void refresh();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the key, the count or a retry changes
  }, [usableKey?.id, pending, retry]);

  // The rows are pending but none can be signed yet: start over shortly, with
  // the device key if there is one, else with the passkey.
  const waiting = state === "passkey_only" && passkeyOp.data?.status === "nothing_to_sign";
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      attemptedFor.current = null;
      queryClient.removeQueries({ queryKey: MEMBER_SIGNING_PREPARE_KEY });
      setState("idle");
      setRetry((value) => value + 1);
      void refresh();
    }, WAITING_RETRY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one timer per waiting period
  }, [waiting]);

  if (!summary.data?.enabled || (pending === 0 && submitted === 0 && state !== "sent")) {
    return null;
  }

  const onApprove = () => {
    if (!draft.data || state === "approving") return;
    setState("approving");
    // Called synchronously from the click: no await before the passkey prompt.
    approveDeviceKey(draft.data).then(
      (key) => {
        queryClient.removeQueries({ queryKey: DEVICE_KEY_DRAFT_QUERY_KEY });
        setState("idle");
        setDeviceKey(key);
        void queryClient.invalidateQueries({ queryKey: SESSION_KEYS_QUERY_KEY });
      },
      (error: unknown) => {
        setState(isCancelled(error) ? "idle" : "error");
        if (!isCancelled(error)) {
          void queryClient.invalidateQueries({ queryKey: DEVICE_KEY_DRAFT_QUERY_KEY });
        }
      },
    );
  };

  const passkeyReady =
    passkeyOp.data?.status === "ready" && passkeyOp.data.signer === "passkey" ? passkeyOp.data : null;
  const onPasskeySign = () => {
    if (!passkeyReady) return;
    setState("signing");
    signMemberOperation(passkeyReady).then(
      () => {
        setState("sent");
        void refresh();
      },
      (error: unknown) => {
        const stale = error instanceof ApiRequestError && STALE_CODES.has(error.code);
        setState(isCancelled(error) || stale ? "passkey_only" : "error");
        void queryClient.invalidateQueries({ queryKey: MEMBER_SIGNING_PREPARE_KEY });
      },
    );
  };

  const needsPasskey =
    passkeyOp.data?.status === "needs_passkey" ||
    (draft.error instanceof ApiRequestError && draft.error.code === "needs_passkey");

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
      {state === "signing" ?
        <p className="m-0 text-muted-foreground" data-testid="member-signing-auto">
          {t("signing")}
        </p>
      : null}
      {needsPasskey ?
        <p className="m-0 text-muted-foreground" data-testid="member-signing-needs-passkey">
          {t("needsPasskey")}
        </p>
      : null}
      {state === "passkey_only" && passkeyOp.data?.status === "nothing_to_sign" ?
        <p className="m-0 text-muted-foreground" data-testid="member-signing-waiting">
          {t("waiting")}
        </p>
      : null}
      {state === "error" || draft.isError && !needsPasskey ?
        <p className="m-0 text-destructive" role="alert">
          {t("error")}
        </p>
      : null}

      {needsKey && !needsPasskey ?
        <div className="grid gap-1" data-testid="member-signing-approve">
          <p className="m-0 text-muted-foreground">{t("approveHint")}</p>
          <Button
            type="button"
            variant="outline"
            className="justify-self-start"
            disabled={!draft.data || state === "approving"}
            onClick={onApprove}
            data-testid="member-signing-sign"
          >
            {state === "approving" ? t("signing")
            : draft.data ? t("sign", { count: pending })
            : t("preparing")}
          </Button>
        </div>
      : null}

      {state === "passkey_only" && passkeyReady ?
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          onClick={onPasskeySign}
          data-testid="member-signing-passkey-sign"
        >
          {t("sign", { count: passkeyReady.operation.count })}
        </Button>
      : null}
    </div>
  );
}
