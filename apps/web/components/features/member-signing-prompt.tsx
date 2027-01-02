"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Button } from "@allaboard/ui/components/button";

import { loadDeviceKey, type DeviceKey } from "@/lib/device-key";
import { ApiRequestError } from "@/lib/map-api-error";
import { MEMBER_ACCOUNT_QUERY_KEY } from "@/lib/member-account-client";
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
import { fetchPasskeyRegistrationOptions, registerPasskeyWithOptions } from "@/lib/passkey-auth";

type SignState = "idle" | "approving" | "signing" | "sent" | "passkey_only" | "error";

/**
 * Nothing signable yet (the operator has not created the term, or the
 * account waits for its top-up): try again this often.
 */
export const WAITING_RETRY_MS = 5_000;

const PASSKEY_REGISTRATION_OPTIONS_KEY = ["passkey-registration-options"] as const;

/** Errors that mean "build it again", not "something broke". */
const STALE_CODES = new Set(["operation_stale", "operation_expired", "operation_not_pending"]);

function isCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === "NotAllowedError";
}

/**
 * "Confirm my validations" (ADR 0011 §3, §3a). The member's pending attestations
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
    // Everything is signed: the next row is a new one, even with the same count.
    if (pending === 0) attemptedFor.current = null;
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

  const needsPasskey =
    passkeyOp.data?.status === "needs_passkey" ||
    (draft.error instanceof ApiRequestError && draft.error.code === "needs_passkey");

  // No P-256 passkey yet (Google sign-in only, or another algorithm): add one
  // here. It creates the account (ADR 0011 §6), then the prompt starts over.
  // The options are fetched before the click, so Safari keeps the prompt in
  // the user gesture; the API keeps them 5 minutes.
  const registration = useQuery({
    queryKey: PASSKEY_REGISTRATION_OPTIONS_KEY,
    queryFn: fetchPasskeyRegistrationOptions,
    enabled: needsPasskey,
    retry: false,
    staleTime: 4 * 60 * 1000,
    refetchInterval: 4 * 60 * 1000,
  });
  const [adding, setAdding] = useState<"idle" | "adding" | "failed">("idle");

  if (!summary.data?.enabled || (pending === 0 && submitted === 0 && state !== "sent")) {
    return null;
  }

  const onAddPasskey = () => {
    if (!registration.data || adding === "adding") return;
    setAdding("adding");
    // Called synchronously from the click: no await before the passkey prompt.
    registerPasskeyWithOptions(registration.data).then(
      async () => {
        setAdding("idle");
        queryClient.removeQueries({ queryKey: PASSKEY_REGISTRATION_OPTIONS_KEY });
        queryClient.removeQueries({ queryKey: DEVICE_KEY_DRAFT_QUERY_KEY });
        queryClient.removeQueries({ queryKey: MEMBER_SIGNING_PREPARE_KEY });
        attemptedFor.current = null;
        setState("idle");
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: MEMBER_ACCOUNT_QUERY_KEY }),
          queryClient.invalidateQueries({ queryKey: ["passkey-credentials"] }),
          queryClient.invalidateQueries({ queryKey: SESSION_KEYS_QUERY_KEY }),
          refresh(),
        ]);
      },
      (error: unknown) => {
        setAdding(isCancelled(error) ? "idle" : "failed");
        // A challenge is used once: fetch fresh options for the next click.
        void queryClient.invalidateQueries({ queryKey: PASSKEY_REGISTRATION_OPTIONS_KEY });
      },
    );
  };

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

  return (
    <div
      className="grid gap-2 rounded-lg border border-ice-line bg-ice-fill p-4 text-sm"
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
        <div className="grid gap-1" data-testid="member-signing-needs-passkey">
          <p className="m-0 text-muted-foreground">{t("needsPasskey")}</p>
          {adding === "failed" || registration.isError ?
            <p className="m-0 text-destructive" role="alert">
              {t("addPasskeyFailed")}
            </p>
          : null}
          <Button
            type="button"
            variant="outline"
            className="justify-self-start"
            disabled={!registration.data || adding === "adding"}
            onClick={onAddPasskey}
            data-testid="member-signing-add-passkey"
          >
            {adding === "adding" ? t("addingPasskey") : t("addPasskey")}
          </Button>
        </div>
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
