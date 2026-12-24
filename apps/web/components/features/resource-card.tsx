import type { Resource } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Row, RowFooter, RowMeta, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { authorLine } from "@/components/features/author-profile-link";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { excerpt } from "@/lib/excerpt";
import { formatShortDateTime } from "@/lib/format-datetime";

type Props = {
  resource: Resource;
  locale: AppLocale;
};

export async function ResourceCard({ resource, locale }: Props) {
  const t = await getTranslations("resources");
  const tCommon = await getTranslations("common");

  return (
    <Row
      as="article"
      status={
        resource.status === "pending" ? (
          <Badge variant="info" data-testid="resource-pending-badge">
            {t("statusPending")}
          </Badge>
        ) : undefined
      }
      head={
        resource.subject ? (
          <RowMeta className="mb-1">
            <b>{resource.subject.name}</b>
          </RowMeta>
        ) : undefined
      }
      footer={
        <RowFooter
          meta={
            <>
              <Link href={`/users/${resource.authorId}`}>{authorLine(resource, tCommon)}</Link>
              <span>{formatShortDateTime(resource.createdAt, locale)}</span>
              {resource.tags?.length ? (
                <span>{resource.tags.map((tag) => `#${tag}`).join(" ")}</span>
              ) : null}
            </>
          }
        />
      }
    >
      <RowTitle>
        <Link
          href={`/resources/${resource.id}`}
          aria-label={t("cardLinkAria", { title: resource.title })}
        >
          {typesetTitle(resource.title)}
        </Link>
      </RowTitle>
      <RowText className="line-clamp-2">{excerpt(resource.body)}</RowText>
    </Row>
  );
}
