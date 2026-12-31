/** Pages of the three lists of `/crew`: `?page=`, `?received=` and `?sent=`. */
export type CrewList = "page" | "received" | "sent";
export type CrewPages = Record<CrewList, number>;

type SearchParams = Record<string, string | string[] | undefined>;

export function parseCrewSearchParams(params: SearchParams): CrewPages {
  const page = (name: CrewList) => {
    const value = params[name];
    const parsed = Number.parseInt(String(Array.isArray(value) ? value[0] : value), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  };
  return { page: page("page"), received: page("received"), sent: page("sent") };
}

export function crewHref(pages: CrewPages): string {
  const query = new URLSearchParams(
    Object.entries(pages)
      .filter(([, page]) => page > 1)
      .map(([name, page]) => [name, String(page)]),
  ).toString();
  return query ? `/crew?${query}` : "/crew";
}
