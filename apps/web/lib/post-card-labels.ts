import { getTranslations } from "next-intl/server";

import type { PostCardLabels } from "@/components/features/post-card";
import type { AppLocale } from "@/i18n/routing";
import { formatShortDateTime } from "@/lib/format-datetime";

/** Labels of the help request rows, for server components. */
export async function getPostCardLabels(locale: AppLocale): Promise<PostCardLabels> {
  const t = await getTranslations("postCard");
  return {
    author: (authorId) => t("author", { authorId }),
    formatDate: (iso) => formatShortDateTime(iso, locale),
    responsesCount: (count) => t("responsesCount", { count }),
    likesCount: (count) => t("likesCount", { count }),
    urgent: t("urgent"),
    resolved: t("resolved"),
    inDiscussion: t("inDiscussion"),
    unanswered: t("unanswered"),
    filterByTagAria: (tag) => t("filterByTagAria", { tag }),
    forProject: (title) => t("forProject", { title }),
  };
}
