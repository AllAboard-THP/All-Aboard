import type {
  MemberSigningAssertion,
  MemberSigningSummary,
  PrepareMemberOperationResponse,
  SubmitMemberOperationResponse,
} from "@allaboard/types";
import { startAuthentication } from "@simplewebauthn/browser";

import { throwFromApiResponse } from "@/lib/map-api-error";

/**
 * Member signing (ADR 0011 §3): the API prepares the operation, this page
 * only asks the passkey to sign its hash and posts the assertion back. No
 * chain code and no key here.
 */
export const MEMBER_SIGNING_QUERY_KEY = ["member-signing"] as const;
export const MEMBER_SIGNING_PREPARE_KEY = ["member-signing", "prepare"] as const;

async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as T;
}

export async function fetchMemberSigningSummary(): Promise<MemberSigningSummary> {
  return readJson(
    await fetch("/api/me/member-signing", { credentials: "include", cache: "no-store" }),
  );
}

export async function prepareMemberOperation(): Promise<PrepareMemberOperationResponse> {
  return readJson(
    await fetch("/api/me/member-signing/prepare", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
    }),
  );
}

/** Milliseconds until a prepared operation should be built again (1 minute of margin). */
export function msUntilRefresh(validUntil: string, now = Date.now()): number {
  return Math.max(Date.parse(validUntil) - now - 60_000, 0);
}

/**
 * Asks the passkey to sign the prepared operation, then sends it. Call this
 * straight from the click handler, with an operation prepared beforehand:
 * Safari only shows the prompt inside the user gesture.
 * A cancelled prompt throws `NotAllowedError` and nothing is sent.
 */
export async function signMemberOperation(
  prepared: Extract<PrepareMemberOperationResponse, { status: "ready" }>,
): Promise<SubmitMemberOperationResponse> {
  const assertion = await startAuthentication({
    optionsJSON: {
      challenge: prepared.operation.challenge,
      rpId: prepared.webauthn.rpId,
      allowCredentials: prepared.webauthn.allowCredentials.map((credential) => ({
        id: credential.id,
        type: "public-key" as const,
        ...(credential.transports ?
          {
            transports: credential.transports as NonNullable<
              Parameters<typeof startAuthentication>[0]["optionsJSON"]["allowCredentials"]
            >[number]["transports"],
          }
        : {}),
      })),
      userVerification: prepared.webauthn.userVerification,
      timeout: 120_000,
    },
  });
  return readJson(
    await fetch(
      `/api/me/member-signing/operations/${encodeURIComponent(prepared.operation.id)}/submit`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify(assertion as MemberSigningAssertion),
      },
    ),
  );
}
