const DEFAULT_API_URL = "http://127.0.0.1:4000";

/**
 * API origin baked into the browser bundle at `next build`. Docker builds get
 * no build args, so deployed bundles hold the local default: prefer the
 * runtime value the ws-token BFF returns (`apiBaseUrl`, from `PUBLIC_API_URL`).
 */
export function getPublicApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  return raw && raw.length > 0 ? raw.replace(/\/$/, "") : DEFAULT_API_URL;
}

function wsBaseUrl(apiBaseUrl?: string): string {
  const httpBase = apiBaseUrl?.trim().replace(/\/$/, "") || getPublicApiBaseUrl();
  return httpBase.replace(/^http/, "ws");
}

/** Inbox channel (`inbox.changed`). */
export function buildInboxWsUrl(token: string, apiBaseUrl?: string): string {
  return `${wsBaseUrl(apiBaseUrl)}/me/ws?token=${encodeURIComponent(token)}`;
}

export function buildConversationWsUrl(
  conversationId: string,
  token: string,
  apiBaseUrl?: string,
): string {
  return `${wsBaseUrl(apiBaseUrl)}/conversations/${encodeURIComponent(conversationId)}/ws?token=${encodeURIComponent(token)}`;
}
