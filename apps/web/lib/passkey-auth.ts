import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import type {
  PasskeyLoginVerifyResponse,
  PasskeyRegisterOptionsBody,
  PasskeyRegisterVerifyResponse,
  PasskeyCredentialListResponse,
} from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

export type PasskeyRegistrationOptions = Parameters<typeof startRegistration>[0]["optionsJSON"];

export async function fetchPasskeyLoginOptions(): Promise<unknown> {
  const res = await fetch("/api/auth/passkey/login/options", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: "{}",
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  const data = JSON.parse(text) as { options: unknown };
  return data.options;
}

export async function registerPasskey(
  body: PasskeyRegisterOptionsBody,
): Promise<PasskeyRegisterVerifyResponse> {
  const optionsRes = await fetch("/api/auth/passkey/register/options", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const optionsText = await optionsRes.text();
  if (!optionsRes.ok) {
    throwFromApiResponse(optionsRes.status, optionsText);
  }
  const { options } = JSON.parse(optionsText) as { options: unknown };

  const registrationResponse = await startRegistration({
    optionsJSON: options as Parameters<
      typeof startRegistration
    >[0]["optionsJSON"],
  });

  const verifyRes = await fetch("/api/auth/passkey/register/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(registrationResponse),
  });
  const verifyText = await verifyRes.text();
  if (!verifyRes.ok) {
    throwFromApiResponse(verifyRes.status, verifyText);
  }
  return JSON.parse(verifyText) as PasskeyRegisterVerifyResponse;
}

export async function verifyPasskeyLoginResponse(
  authResponse: Awaited<ReturnType<typeof startAuthentication>>,
): Promise<PasskeyLoginVerifyResponse> {
  const verifyRes = await fetch("/api/auth/passkey/login/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(authResponse),
  });
  const verifyText = await verifyRes.text();
  if (!verifyRes.ok) {
    throwFromApiResponse(verifyRes.status, verifyText);
  }
  return JSON.parse(verifyText) as PasskeyLoginVerifyResponse;
}

export async function loginWithPasskey(
  options?: unknown,
): Promise<PasskeyLoginVerifyResponse> {
  const loginOptions = options ?? (await fetchPasskeyLoginOptions());

  const authResponse = await startAuthentication({
    optionsJSON: loginOptions as Parameters<
      typeof startAuthentication
    >[0]["optionsJSON"],
  });

  return verifyPasskeyLoginResponse(authResponse);
}

export async function fetchPasskeyCredentials(): Promise<PasskeyCredentialListResponse> {
  const res = await fetch("/api/auth/passkey/credentials", {
    credentials: "include",
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as PasskeyCredentialListResponse;
}

export async function revokePasskeyCredential(id: string): Promise<void> {
  const res = await fetch(
    `/api/auth/passkey/credentials/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      credentials: "include",
    },
  );
  if (res.status === 204) return;
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
}

/** Registration options for a new passkey on this account. Fetch before the click (Safari). */
export async function fetchPasskeyRegistrationOptions(): Promise<PasskeyRegistrationOptions> {
  const optionsRes = await fetch("/api/auth/passkey/register/options", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: "{}",
  });
  const optionsText = await optionsRes.text();
  if (!optionsRes.ok) {
    throwFromApiResponse(optionsRes.status, optionsText);
  }
  return (JSON.parse(optionsText) as { options: PasskeyRegistrationOptions }).options;
}

/**
 * Creates the passkey from options fetched earlier, then saves it. The passkey
 * prompt opens before any `await`, so it stays inside the click's user gesture.
 */
export async function registerPasskeyWithOptions(
  options: PasskeyRegistrationOptions,
): Promise<void> {
  const registrationResponse = await startRegistration({ optionsJSON: options });

  const verifyRes = await fetch("/api/auth/passkey/register/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(registrationResponse),
  });
  const verifyText = await verifyRes.text();
  if (!verifyRes.ok) {
    throwFromApiResponse(verifyRes.status, verifyText);
  }
}

export async function addPasskeyToAccount(): Promise<void> {
  await registerPasskeyWithOptions(await fetchPasskeyRegistrationOptions());
}
