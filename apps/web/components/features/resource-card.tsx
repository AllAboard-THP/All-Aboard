import type { Resource } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Row, RowFooter, RowMeta, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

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
        resource.subject || resource.tags?.length ? (
          <RowMeta className="mb-1">
            {resource.subject ? <b>{resource.subject.name}</b> : null}
            {resource.tags?.map((tag) => <span key={tag}>#{tag}</span>)}
          </RowMeta>
        ) : undefined
      }
      footer={
        <RowFooter
          meta={
            <>
              <Link href={`/users/${resource.authorId}`}>
                {tCommon("author", { authorId: resource.authorId })}
              </Link>
              <span>{formatShortDateTime(resource.createdAt, locale)}</span>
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
