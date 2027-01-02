/**
 * Address of a project's demo (Docs/product/projects.md, slice 12). It is shown
 * to visitors as a link and never opened by the API.
 */
import { isIP } from "node:net";

export const DEMO_URL_MAX = 300;

/** Names that never lead to a public site. */
const PRIVATE_SUFFIX_RE = /\.(?:localhost|local|internal)$/;

export type DemoUrlResult = { ok: true; url: string | null } | { ok: false };

/** `null`, empty or absent: no demo. Otherwise the address as browsers read it. */
export function parseDemoUrl(value: string | null | undefined): DemoUrlResult {
  const text = value?.trim();
  if (!text) return { ok: true, url: null };
  // The parser accepts `https:example.com`, spaces and line breaks inside.
  if (text.length > DEMO_URL_MAX || !/^https:\/\//i.test(text) || /\s/.test(text)) {
    return { ok: false };
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false };
  }
  if (url.username || url.password) return { ok: false };
  // The parser already turned `2130706433` or `0x7f.1` into `127.0.0.1`.
  const host = url.hostname.replace(/\.$/, "");
  if (!host.includes(".") || host.startsWith("[") || isIP(host) || PRIVATE_SUFFIX_RE.test(host)) {
    return { ok: false };
  }
  url.hostname = host;
  // Encoded characters make it longer.
  return url.href.length > DEMO_URL_MAX ? { ok: false } : { ok: true, url: url.href };
}
