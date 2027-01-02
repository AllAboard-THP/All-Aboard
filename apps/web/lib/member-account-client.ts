import type { MemberAccountResponse } from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

export const MEMBER_ACCOUNT_QUERY_KEY = ["member-account"] as const;

export async function fetchMemberAccount(): Promise<MemberAccountResponse> {
  const res = await fetch("/api/me/member-account", {
    credentials: "include",
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return JSON.parse(text) as MemberAccountResponse;
}

/** `0x1234…abcd`: enough to recognise an address, not to read it aloud. */
export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}
