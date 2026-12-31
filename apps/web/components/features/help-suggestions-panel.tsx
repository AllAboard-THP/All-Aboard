import type { HelpSuggestion } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Panel } from "@allaboard/ui/components/panel";
import { Rows } from "@allaboard/ui/components/rows";

import { PostCard, type PostCardLabels } from "@/components/features/post-card";
import { Link } from "@/i18n/navigation";
import { FEED_DEFAULT_LIMIT, feedHref } from "@/lib/feed-search-params";

/** "You can help here", beside the feed (help-requests.md). */
export async function HelpSuggestionsPanel({
  items,
  labels,
}: {
  items: HelpSuggestion[];
  labels: PostCardLabels;
}) {
  const t = await getTranslations("feed.suggestions");
  return (
    <div data-testid="feed-suggestions">
      <Panel
        className="[--gutter:1.25rem]"
        title={t("title")}
        description={t("description")}
        actions={
          <Link
            href={feedHref({ state: "for_you", page: 1, limit: FEED_DEFAULT_LIMIT })}
            className="link text-sm"
          >
            {t("all")}
          </Link>
        }
      >
        <Rows bare>
          {items.map(({ request, topics }) => (
            <li key={request.id}>
              <PostCard
                item={request}
                labels={labels}
                note={t("why", { topics: topics.join(", ") })}
                compact
              />
            </li>
          ))}
        </Rows>
      </Panel>
    </div>
  );
}
