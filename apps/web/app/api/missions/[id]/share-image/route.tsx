import { getTranslations } from "next-intl/server";

import { routing } from "@/i18n/routing";
import { fetchMission } from "@/lib/api-server";
import { shareImageResponse } from "@/lib/share-image-response";

type RouteContext = { params: Promise<{ id: string }> };

/** Share image of a mission (missions.md, slice 3): its title and its type. No member name. */
export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const result = await fetchMission(id);
  if (!result.ok) {
    const missing = result.status === 404;
    return Response.json(
      { error: missing ? "mission_not_found" : "service_unavailable" },
      { status: missing ? 404 : 502 },
    );
  }
  const asked = new URL(request.url).searchParams.get("locale");
  const locale = routing.locales.find((one) => one === asked) ?? routing.defaultLocale;
  const t = await getTranslations({ locale, namespace: "missions" });
  return shareImageResponse(result.data.item.title, t(`kind.${result.data.item.kind}`));
}
