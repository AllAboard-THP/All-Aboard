import type { UserRole } from "@allaboard/types";

const ROLE_KEYS = {
  admin: "roleAdmin",
  mentor: "roleMentor",
  student: "roleStudent",
} as const satisfies Record<UserRole, string>;

/** A role in words (messages of "admin.users"), so profiles and the admin table agree. */
export function roleLabel(role: UserRole, t: (key: (typeof ROLE_KEYS)[UserRole]) => string): string {
  return t(ROLE_KEYS[role]);
}
