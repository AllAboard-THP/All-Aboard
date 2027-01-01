import type { UserRole } from "@allaboard/types";

/** Who posts missions. The API decides, with the same rule in `lib/auth-helpers.ts`. */
export function canPostMissions(role: UserRole): boolean {
  return role === "mentor" || role === "admin";
}
