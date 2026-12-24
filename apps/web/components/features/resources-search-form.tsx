"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";
import { SearchField } from "@allaboard/ui/components/search-field";

import { useRouter } from "@/i18n/navigation";
import {
  resourcesHref,
  type ResourcesPageParams,
} from "@/lib/resources-search-params";

type Props = {
  params: ResourcesPageParams;
};

export function ResourcesSearchForm({ params }: Props) {
  const t = useTranslations("resources");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(params.q ?? "");

  useEffect(() => {
    setSearch(params.q ?? "");
  }, [params.q]);

  function navigate(next: ResourcesPageParams) {
    startTransition(() => {
      router.push(resourcesHref(next));
    });
  }

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = search.trim();
    navigate({
      ...params,
      page: 1,
      q: q.length > 0 ? q : undefined,
    });
  }

  function clearSearch() {
    setSearch("");
    navigate({
      page: 1,
      limit: params.limit,
    });
  }

  return (
    <div className="flex flex-col gap-2" data-testid="resources-search-form">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={handleSearchSubmit}
        role="search"
      >
        <SearchField
          className="min-w-[12rem]"
          name="q"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchAria")}
          submitLabel={t("searchSubmit")}
          disabled={isPending}
        />
        {params.q ? (
          <Button
            type="button"
            variant="quiet"
            disabled={isPending}
            onClick={clearSearch}
          >
            {t("clearSearch")}
          </Button>
        ) : null}
      </form>

      {params.q ? (
        <p className="m-0 text-sm text-muted-foreground">
          {t("searchResultsHint", { query: params.q })}
        </p>
      ) : null}

      {isPending ? (
        <p
          className="m-0 text-sm text-muted-foreground"
          data-testid="resources-search-pending"
        >
          {t("filterPending")}
        </p>
      ) : null}
    </div>
  );
}
