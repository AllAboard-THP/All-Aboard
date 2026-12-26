import { getTranslations } from "next-intl/server";

import { PagePagination } from "@/components/features/page-pagination";
import {
  publicUserHref,
  type PublicUserPageParams,
} from "@/lib/user-search-params";

type Props = {
  userId: string;
  params: PublicUserPageParams;
  page: number;
  limit: number;
  total: number;
};

export async function UserProfilePagination({
  userId,
  params,
  page,
  limit,
  total,
}: Props) {
  const t = await getTranslations("profile.public");
  const totalPages = Math.max(1, Math.ceil(total / limit));

  if (totalPages <= 1) {
    return null;
  }

  return (
    <PagePagination
      ariaLabel={t("paginationAria")}
      testId="user-profile-pagination"
      summary={t("paginationSummary", { page, totalPages, total })}
      previous={{
        label: t("paginationPrev"),
        href: page > 1 ? publicUserHref(userId, { ...params, page: page - 1 }) : undefined,
      }}
      next={{
        label: t("paginationNext"),
        href: page < totalPages ? publicUserHref(userId, { ...params, page: page + 1 }) : undefined,
      }}
    />
  );
}
