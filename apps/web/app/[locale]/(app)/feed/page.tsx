import type { Metadata } from "next";
import { cookies } from "next/headers";

import { fetchFeed, fetchHelpSuggestions, fetchSubjects } from "@/lib/api-server";
import { HomeContent } from "@/components/features/home-content";
import { parseFeedPageSearchParams } from "@/lib/feed-search-params";

export const dynamic = "force-dynamic";

/**
 * It lists projects, whose pages stay out of search engines (projects.md, slice
 * 18). `follow`: each help request can still be found.
 */
export const metadata: Metadata = { robots: { index: false, follow: true } };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function HomePage({ searchParams }: Props) {
  const resolvedSearchParams = await searchParams;
  const params = parseFeedPageSearchParams(resolvedSearchParams);

  const token = (await cookies()).get("access_token")?.value;
  const forYou = params.state === "for_you";

  const [feedResult, subjectsResult, suggestionsResult] = await Promise.all([
    forYou ? null : fetchFeed(params, { withProjects: true }),
    fetchSubjects(),
    // Beside the feed: a few more than it shows, some are already in the list.
    token ? fetchHelpSuggestions(token, forYou ? params : { page: 1, limit: 8 }) : null,
  ]);
  // The panel beside the feed can be missing; the list of `for_you` says why.
  const error = forYou ? suggestionsResult : feedResult;
  const signedOut = !suggestionsResult || (!suggestionsResult.ok && suggestionsResult.status === 401);

  return (
    <HomeContent
      feed={feedResult?.ok ? feedResult.data : null}
      feedError={error && !error.ok && !(forYou && signedOut) ? error.error : null}
      suggestions={suggestionsResult?.ok ? suggestionsResult.data : null}
      signedIn={!signedOut}
      subjects={subjectsResult.ok ? subjectsResult.data.items : []}
      params={params}
    />
  );
}
