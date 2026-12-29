/** Picture shown when a project (projects.md, slice 13) or a mission is shared. */
import type { Mission, Project } from "@allaboard/types";

import { coverSrc } from "@/lib/project-cover";

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

type HeadersLike = { get(name: string): string | null };

/**
 * Address of the site as the visitor sees it. Networks need an absolute image
 * address and the app does not know its own: the proxy says it.
 *
 * Not for the scheme of a public site: behind Cloudflare, the last proxy hears
 * plain http and says so. Only local addresses can be http.
 */
export function requestOrigin(headers: HeadersLike): string | null {
  const first = (name: string) => headers.get(name)?.split(",")[0]?.trim() || null;
  const host = first("x-forwarded-host") ?? first("host");
  if (!host) return null;
  const local = !host.includes(".") || /^[\d.]+(?::\d+)?$/.test(host);
  const proto = local && first("x-forwarded-proto") !== "https" ? "http" : "https";
  try {
    const url = new URL(`${proto}://${host}`);
    // Only a host: nothing that would change the address that follows.
    return url.host === host.toLowerCase() ? url.origin : null;
  } catch {
    return null;
  }
}

/** The cover, or an image made from the title and the summary. */
export function projectShareImage(project: Project, origin: string) {
  const path =
    project.cover ?
      coverSrc(project.id, project.cover.version, "share")
      // Networks keep their copy: a new text needs a new address.
    : `/api/projects/${encodeURIComponent(project.id)}/share-image?v=${Date.parse(project.updatedAt) || 0}`;
  return {
    url: `${origin}${path}`,
    ...SHARE_IMAGE_SIZE,
    type: project.cover ? "image/jpeg" : "image/png",
    alt: project.cover?.alt ?? project.title,
  };
}

/** An image made from the title and the type (missions.md, slice 3). */
export function missionShareImage(mission: Mission, origin: string, locale: string) {
  const version = Date.parse(mission.updatedAt) || 0;
  return {
    url: `${origin}/api/missions/${encodeURIComponent(mission.id)}/share-image?locale=${locale}&v=${version}`,
    ...SHARE_IMAGE_SIZE,
    type: "image/png",
    alt: mission.title,
  };
}

/**
 * What the font of the generated image can draw. For anything else, `next/og`
 * would send the characters to Google Fonts or to an emoji CDN. `©` and `®`
 * count as emoji there.
 */
const DRAWABLE =
  /[\u0020-\u007e\u00a0-\u00a8\u00aa-\u00ac\u00af-\u00ff\u0131\u0152\u0153\u2013\u2014\u2018-\u201a\u201c-\u201e\u2022\u2026\u2039\u203a\u20ac]/;

/** Letters with a stroke, which Unicode does not split into a letter and an accent. */
const PLAIN_LETTER: Record<string, string> = { Ł: "L", ł: "l", Đ: "D", đ: "d", Ħ: "H", ħ: "h" };

/**
 * The text without what cannot be drawn: `Łódź 🚲` gives `Lódz`. Empty when
 * most of its letters are missing: the rest would mean nothing.
 */
export function drawableText(text: string): string {
  let out = "";
  let kept = 0;
  let lost = 0;
  for (const char of text.normalize("NFC").replace(/[\u2000-\u200a\u202f\s]/g, " ")) {
    // `ź` is not in the font, `z` is.
    const drawn = [char, PLAIN_LETTER[char], char.normalize("NFD").charAt(0)].find(
      (one) => one && DRAWABLE.test(one),
    );
    if (drawn) out += drawn;
    if (/\p{L}/u.test(char)) {
      if (drawn) kept += 1;
      else lost += 1;
    }
  }
  return lost > kept ? "" : out.replace(/ {2,}/g, " ").trim();
}
