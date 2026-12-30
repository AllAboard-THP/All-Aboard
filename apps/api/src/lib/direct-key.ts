/** One key for two members, in either order: direct conversations and connections. */
export function directKeyFor(userAId: string, userBId: string): string {
  return [userAId, userBId].sort().join(":");
}
