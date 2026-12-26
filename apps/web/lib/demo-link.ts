/** Link to a project's demo (projects.md, slice 12): an address a member typed. */
export const DEMO_LINK_REL = "noopener noreferrer nofollow ugc";

/** Site name shown with the link, so that nobody clicks blindly. */
export function demoHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
