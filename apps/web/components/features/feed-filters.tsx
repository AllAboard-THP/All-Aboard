"use client";

import { useEffect, useState, useTransition } from "react";
import { ChevronDownIcon } from "lucide-react";
import type { Subject } from "@allaboard/types";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";
import { ChoiceRow } from "@allaboard/ui/components/choice-row";
import { Input } from "@allaboard/ui/components/input";
import { SearchSubmit } from "@allaboard/ui/components/search-submit";
import { cn } from "@allaboard/ui/lib/utils";

import { useRouter } from "@/i18n/navigation";
import {
  feedHref,
  type FeedPageParams,
} from "@/lib/feed-search-params";

/**
 * The busiest subjects, one click away on one line. A button unfolds the others;
 * on a phone the row slides and shows them all.
 */
const SUBJECTS_SHOWN = 5;

type Props = {
  subjects: Subject[];
  params: FeedPageParams;
};

export function FeedFilters({ subjects, params }: Props) {
  const t = useTranslations("feed");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(params.q ?? "");
  const [allShown, setAllShown] = useState(false);

  useEffect(() => {
    setSearch(params.q ?? "");
  }, [params.q]);

  function navigate(next: FeedPageParams) {
    startTransition(() => {
      router.push(feedHref(next));
    });
  }

  function handleSubjectClick(slug: string) {
    const nextSubject = params.subject === slug ? undefined : slug;
    navigate({
      ...params,
      page: 1,
      subject: nextSubject,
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

  function clearFilters() {
    setSearch("");
    navigate({
      page: 1,
      limit: params.limit,
    });
  }

  const hasActiveFilters = Boolean(params.subject || params.tag || params.q);

  return (
    <div className="flex flex-col gap-4" data-testid="feed-filters">
      {subjects.length > 0 ? (
        <ChoiceRow role="group" aria-label={t("subjectFilterAria")}>
          <Button
            type="button"
            size="sm"
            variant="choice"
            aria-pressed={!params.subject}
            disabled={isPending}
            onClick={() => navigate({ ...params, page: 1, subject: undefined })}
          >
            {t("allSubjects")}
          </Button>
          {subjects.map((subject, index) => {
            const selected = params.subject === subject.slug;
            const folded = !allShown && !selected && index >= SUBJECTS_SHOWN;
            return (
              <Button
                key={subject.id}
                type="button"
                size="sm"
                variant="choice"
                className={folded ? "sm:hidden" : undefined}
                aria-pressed={selected}
                disabled={isPending}
                onClick={() => handleSubjectClick(subject.slug)}
              >
                {subject.name}
              </Button>
            );
          })}
          {subjects.length > SUBJECTS_SHOWN ? (
            <Button
              type="button"
              size="sm"
              variant="choice"
              className="gap-1 pr-2.5 max-sm:hidden"
              aria-expanded={allShown}
              onClick={() => setAllShown((shown) => !shown)}
            >
              {allShown
                ? t("fewerSubjects")
                : t("moreSubjects", { count: subjects.length - SUBJECTS_SHOWN })}
              <ChevronDownIcon
                className={cn("size-3.5 transition-transform duration-300", allShown && "rotate-180")}
                aria-hidden
              />
            </Button>
          ) : null}
        </ChoiceRow>
      ) : null}

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={handleSearchSubmit}
        role="search"
      >
        <Input
          type="search"
          name="q"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchAria")}
          className="min-w-0 flex-1"
          autoComplete="off"
          disabled={isPending}
        />
        <SearchSubmit label={t("searchSubmit")} disabled={isPending} />
        {hasActiveFilters ? (
          <Button
            type="button"
            variant="quiet"
            disabled={isPending}
            onClick={clearFilters}
          >
            {t("clearFilters")}
          </Button>
        ) : null}
      </form>

      {params.tag ? (
        <p className="m-0 text-sm text-muted-foreground">
          {t("activeTagFilter", { tag: params.tag })}
          {" · "}
          <button
            type="button"
            className="link cursor-pointer"
            onClick={() =>
              navigate({
                ...params,
                page: 1,
                tag: undefined,
              })
            }
          >
            {t("clearTagFilter")}
          </button>
        </p>
      ) : null}

      {isPending ? (
        <p
          className="m-0 text-sm text-muted-foreground"
          data-testid="feed-filter-pending"
        >
          {t("filterPending")}
        </p>
      ) : null}
    </div>
  );
}
