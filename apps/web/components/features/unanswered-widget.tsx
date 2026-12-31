import type { HelpRequest } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Panel } from "@allaboard/ui/components/panel";
import { Rows } from "@allaboard/ui/components/rows";

import { PostCard, type PostCardLabels } from "@/components/features/post-card";
import { Link } from "@/i18n/navigation";
import { FEED_DEFAULT_LIMIT, feedHref } from "@/lib/feed-search-params";

type Props = {
  items: HelpRequest[];
  labels: PostCardLabels;
};

/** Beside the feed: a panel that sits on the ribbon, as the example of the landing. */
export async function UnansweredWidget({ items, labels }: Props) {
  const t = await getTranslations("feed");

  if (items.length === 0) {
    return null;
  }

  return (
    <aside aria-label={t("unansweredAria")} data-testid="feed-unanswered-widget">
      <Panel
        className="[--gutter:1.25rem]"
        title={t("unansweredTitle")}
        description={t("unansweredDescription")}
        actions={
          <Link
            href={feedHref({ state: "unanswered", page: 1, limit: FEED_DEFAULT_LIMIT })}
            className="link text-sm"
          >
            {t("unansweredAll")}
          </Link>
        }
      >
        <Rows bare>
          {items.map((item) => (
            <li key={item.id}>
              <PostCard item={item} labels={labels} compact />
            </li>
          ))}
        </Rows>
      </Panel>
    </aside>
  );
}
