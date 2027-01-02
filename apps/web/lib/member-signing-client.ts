import type {
  ApproveMemberSessionKeyResponse,
  CreateMemberSessionKeyResponse,
  MemberSessionKeyListResponse,
  MemberSigningAssertion,
  MemberSigningSummary,
  MemberSigningWebAuthnOptions,
  PrepareMemberOperationResponse,
  RevokeMemberSessionKeyResponse,
  SubmitMemberOperationResponse,
} from "@allaboard/types";
import { startAuthentication } from "@simplewebauthn/browser";

import {
  deleteDeviceKey,
  deviceLabel,
  generateDeviceKey,
  saveDeviceKey,
  signDigest,
  type DeviceKey,
} from "@/lib/device-key";
import { ApiRequestError, throwFromApiResponse } from "@/lib/map-api-error";

/**
 * Member signing (ADR 0011 §3, §3a): the API prepares each operation; this
 * page only signs its hash, with the passkey (one prompt) or with this
 * device's session key (no prompt), and posts the signature back. No chain
 * code and no bundler here.
 */
export const MEMBER_SIGNING_QUERY_KEY = ["member-signing"] as const;
export const MEMBER_SIGNING_PREPARE_KEY = ["member-signing", "prepare"] as const;
/** Own prefix: refreshing the signing summary must not register a new device key. */
export const SESSION_KEYS_QUERY_KEY = ["member-session-keys"] as const;
export const DEVICE_KEY_DRAFT_QUERY_KEY = ["member-session-key-draft"] as const;

type ReadyPasskey = Extract<PrepareMemberOperationResponse, { status: "ready"; signer: "passkey" }>;

async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as T;
}

function post(url: string, body?: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    ...(body !== undefined ?
      { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
    : {}),
  });
}

export async function fetchMemberSigningSummary(): Promise<MemberSigningSummary> {
  return readJson(
    await fetch("/api/me/member-signing", { credentials: "include", cache: "no-store" }),
  );
}

/** Without a session key: an operation for the passkey. With one: for that key. */
export async function prepareMemberOperation(
  options: { sessionKeyId?: string } = {},
): Promise<PrepareMemberOperationResponse> {
  return readJson(await post("/api/me/member-signing/prepare", options));
}

/** Milliseconds until a prepared operation should be built again (1 minute of margin). */
export function msUntilRefresh(validUntil: string, now = Date.now()): number {
  return Math.max(Date.parse(validUntil) - now - 60_000, 0);
}

/**
 * Starts the passkey prompt for `challenge`. Call it straight from a click
 * handler, with everything prepared beforehand: Safari only shows the prompt
 * inside the user gesture. A cancelled prompt throws `NotAllowedError`.
 */
function passkeyAssertion(
  challenge: string,
  webauthn: MemberSigningWebAuthnOptions,
): ReturnType<typeof startAuthentication> {
  return startAuthentication({
    optionsJSON: {
      challenge,
      rpId: webauthn.rpId,
      allowCredentials: webauthn.allowCredentials.map((credential) => ({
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
      userVerification: webauthn.userVerification,
      timeout: 120_000,
    },
  });
}

async function submit(operationId: string, body: unknown): Promise<SubmitMemberOperationResponse> {
  return readJson(
    await post(`/api/me/member-signing/operations/${encodeURIComponent(operationId)}/submit`, body),
  );
}

/** Passkey path (one prompt): sign the prepared operation, then send it. */
export async function signMemberOperation(prepared: ReadyPasskey): Promise<SubmitMemberOperationResponse> {
  const assertion = await passkeyAssertion(prepared.operation.challenge, prepared.webauthn);
  return submit(prepared.operation.id, assertion as MemberSigningAssertion);
}

export async function fetchSessionKeys(): Promise<MemberSessionKeyListResponse> {
  return readJson(await fetch("/api/me/session-keys", { credentials: "include", cache: "no-store" }));
}

/** A key generated here, registered but not approved yet: kept in memory only. */
export type DeviceKeyDraft = {
  privateKey: string;
  address: string;
  created: CreateMemberSessionKeyResponse;
};

/** Generates this device's key and registers its address. Call before the click. */
export async function draftDeviceKey(userAgent: string): Promise<DeviceKeyDraft> {
  const key = generateDeviceKey();
  const created = await readJson<CreateMemberSessionKeyResponse>(
    await post("/api/me/session-keys", { address: key.address, label: deviceLabel(userAgent) }),
  );
  return { ...key, created };
}

/**
 * The one passkey prompt per device and period: approves the drafted key,
 * then stores it in this browser. Call straight from the click handler.
 */
export async function approveDeviceKey(draft: DeviceKeyDraft): Promise<DeviceKey> {
  const assertion = await passkeyAssertion(
    draft.created.approval.challenge,
    draft.created.approval.webauthn,
  );
  const { sessionKey } = await readJson<ApproveMemberSessionKeyResponse>(
    await post(
      `/api/me/session-keys/${encodeURIComponent(draft.created.sessionKey.id)}/approve`,
      assertion,
    ),
  );
  const key: DeviceKey = {
    id: sessionKey.id,
    address: draft.address,
    privateKey: draft.privateKey,
    validUntil: sessionKey.validUntil,
  };
  try {
    await saveDeviceKey(key);
  } catch {
    // No IndexedDB (some private windows): the key still signs while the page
    // stays open; the next visit approves a new one.
  }
  return key;
}

export type DeviceSignResult =
  | { status: "signed"; count: number }
  | { status: "nothing_to_sign" }
  | { status: "key_unusable" };

/**
 * No prompt: signs every pending row this device's key may sign, one
 * operation of up to 10 rows at a time. A key the server no longer accepts is
 * deleted from this browser.
 */
export async function signWithDeviceKey(key: DeviceKey, maxRounds = 3): Promise<DeviceSignResult> {
  let count = 0;
  for (let round = 0; round < maxRounds; round += 1) {
    const prepared = await prepareMemberOperation({ sessionKeyId: key.id });
    if (prepared.status === "session_key_unusable" || prepared.status === "needs_passkey") {
      await deleteDeviceKey();
      return { status: "key_unusable" };
    }
    if (prepared.status !== "ready" || prepared.signer !== "session_key") break;
    try {
      const sent = await submit(prepared.operation.id, {
        signature: signDigest(key.privateKey, prepared.operation.digest),
      });
      count += sent.count;
    } catch (error) {
      // Built again on the next round (a +1 withdrawn meanwhile, an expired window).
      if (error instanceof ApiRequestError && error.status === 409) continue;
      throw error;
    }
  }
  return count > 0 ? { status: "signed", count } : { status: "nothing_to_sign" };
}

/** Removing a device: at once, or after one passkey prompt for an installed key. */
export async function prepareDeviceRemoval(id: string): Promise<RevokeMemberSessionKeyResponse> {
  return readJson(await post(`/api/me/session-keys/${encodeURIComponent(id)}/revoke`));
}

export async function confirmDeviceRemoval(
  prepared: Extract<RevokeMemberSessionKeyResponse, { status: "ready" }>,
): Promise<SubmitMemberOperationResponse> {
  return signMemberOperation(prepared);
}
