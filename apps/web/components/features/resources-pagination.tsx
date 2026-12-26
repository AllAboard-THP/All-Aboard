import { getTranslations } from "next-intl/server";

import { PagePagination } from "@/components/features/page-pagination";
import {
  resourcesPageHref,
  type ResourcesPageParams,
} from "@/lib/resources-search-params";

type Props = {
  params: ResourcesPageParams;
  page: number;
  limit: number;
  total: number;
};

export async function ResourcesPagination({
  params,
  page,
  limit,
  total,
}: Props) {
  const t = await getTranslations("resources");
  const totalPages = Math.max(1, Math.ceil(total / limit));

  if (totalPages <= 1) {
    return null;
  }

  return (
    <PagePagination
      ariaLabel={t("paginationAria")}
      testId="resources-pagination"
      summary={t("paginationSummary", { page, totalPages, total })}
      previous={{
        label: t("paginationPrev"),
        href: page > 1 ? resourcesPageHref(params, page - 1) : undefined,
      }}
      next={{
        label: t("paginationNext"),
        href: page < totalPages ? resourcesPageHref(params, page + 1) : undefined,
      }}
    />
  );
}
