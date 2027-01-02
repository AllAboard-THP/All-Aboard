/** Actions per member in a rolling window. In memory: one API instance today. */
export function createRollingLimit(max: number, windowMs: number): (key: string) => boolean {
  const recent = new Map<string, number[]>();
  /** True, and counted, when the member is under the limit. */
  return (key) => {
    const now = Date.now();
    const kept = (recent.get(key) ?? []).filter((at) => at > now - windowMs);
    const allowed = kept.length < max;
    if (allowed) kept.push(now);
    recent.set(key, kept);
    return allowed;
  };
}
