import type { Mission } from "@allaboard/types";

/** `missions` translator, from a page or from a component. */
type Translate = (key: string, values?: Record<string, string>) => string;

/** "À distance", "Lyon, sur place". Null on missions posted before slice 9. */
export function missionPlace(
  t: Translate,
  mission: Pick<Mission, "workMode" | "city">,
): string | null {
  if (!mission.workMode) return null;
  return t(`where.${mission.workMode}`, { city: mission.city ?? "" });
}
