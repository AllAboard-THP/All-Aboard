import { getTranslations } from "next-intl/server";

import { PagePagination } from "@/components/features/page-pagination";
import {
  feedPageHref,
  type FeedPageParams,
} from "@/lib/feed-search-params";

type Props = {
  params: FeedPageParams;
  page: number;
  limit: number;
  total: number;
  basePath?: string;
  /** What `total` counts. */
  counts?: "requests" | "projects" | "all";
};

export async function FeedPagination({ params, page, limit, total, basePath, counts = "requests" }: Props) {
  const t = await getTranslations("feed");
  const totalPages = Math.max(1, Math.ceil(total / limit));

  if (totalPages <= 1) {
    return null;
  }

  return (
    <PagePagination
      ariaLabel={t("paginationAria")}
      testId="feed-pagination"
      summary={t("paginationSummary", { page, totalPages, total, counts })}
      previous={{
        label: t("paginationPrev"),
        href: page > 1 ? feedPageHref(params, page - 1, basePath) : undefined,
      }}
      next={{
        label: t("paginationNext"),
        href: page < totalPages ? feedPageHref(params, page + 1, basePath) : undefined,
      }}
    />
  );
}
