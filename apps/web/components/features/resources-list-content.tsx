import type { ResourcesListResponse } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Rows } from "@allaboard/ui/components/rows";

import { ResourceCard } from "@/components/features/resource-card";
import { ResourcesNewCta } from "@/components/features/resources-new-cta";
import { ResourcesPagination } from "@/components/features/resources-pagination";
import { ResourcesSearchForm } from "@/components/features/resources-search-form";
import type { ResourcesPageParams } from "@/lib/resources-search-params";
import type { AppLocale } from "@/i18n/routing";

type Props = {
  data: ResourcesListResponse | null;
  error: string | null;
  params: ResourcesPageParams;
};

export async function ResourcesListContent({ data, error, params }: Props) {
  const t = await getTranslations("resources");
  const locale = (await getLocale()) as AppLocale;
  const items = data?.items ?? [];
  const hasSearch = Boolean(params.q);

  return (
    <Page>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={<ResourcesNewCta />}
      />

      <ResourcesSearchForm params={params} />

      {error ? (
        <Alert variant="destructive" data-testid="resources-load-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {!error && items.length === 0 && hasSearch ? (
        <EmptyState
          data-testid="resources-empty-search"
          title={t("emptySearchTitle")}
          description={t("emptySearchDescription", { query: params.q ?? "" })}
        />
      ) : null}

      {!error && items.length === 0 && !hasSearch ? (
        <EmptyState
          data-testid="resources-empty"
          title={t("emptyTitle")}
          description={t("emptyDescription")}
        />
      ) : null}

      {!error && items.length > 0 ? (
        <section aria-label={t("listSectionAria")}>
          {hasSearch ? (
            <p className="mb-4 text-sm text-muted-foreground">
              {t("searchResults", { count: data!.pagination.total, query: params.q ?? "" })}
            </p>
          ) : null}
          <Rows data-testid="resources-list">
            {items.map((resource) => (
              <li key={resource.id}>
                <ResourceCard resource={resource} locale={locale} />
              </li>
            ))}
          </Rows>
          {data?.pagination ? (
            <ResourcesPagination
              params={params}
              page={data.pagination.page}
              limit={data.pagination.limit}
              total={data.pagination.total}
            />
          ) : null}
        </section>
      ) : null}
    </Page>
  );
}
