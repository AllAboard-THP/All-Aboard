"use client";

import { useEffect, useState, useTransition } from "react";
import type { Subject } from "@allaboard/types";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";
import { ChoiceRow } from "@allaboard/ui/components/choice-row";
import { SearchField } from "@allaboard/ui/components/search-field";

import { FilterMenu } from "@/components/features/filter-menu";
import { Link, useRouter } from "@/i18n/navigation";
import {
  FEED_STATES,
  feedHref,
  listsRequestsOnly,
  type FeedPageParams,
} from "@/lib/feed-search-params";

type Props = {
  subjects: Subject[];
  params: FeedPageParams;
  /** "For you" needs to know who is reading. */
  signedIn?: boolean;
};

export function FeedFilters({ subjects, params: shown, signedIn = false }: Props) {
  const t = useTranslations("feed");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Any other filter leaves the suggestions, a list of their own.
  const forYou = shown.state === "for_you";
  const params: FeedPageParams = forYou ? { ...shown, state: undefined, type: "requests" } : shown;
  const [search, setSearch] = useState(params.q ?? "");

  useEffect(() => {
    setSearch(params.q ?? "");
  }, [params.q]);

  function navigate(next: FeedPageParams) {
    startTransition(() => {
      router.push(feedHref(next));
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
      type: forYou ? undefined : params.type,
      page: 1,
      limit: params.limit,
    });
  }

  const requestsOnly = listsRequestsOnly(params);
  const hasActiveFilters = requestsOnly || forYou || Boolean(params.q);
  // A subject and a tag belong to requests: "All" would list the same, and
  // "Projects" lets go of them.
  const current = requestsOnly ? "requests" : (params.type ?? "all");
  const types = (["all", "requests", "projects"] as const).filter(
    (type) => type !== "all" || !(params.subject || params.tag),
  );
  const typeHref = (type: (typeof types)[number]) =>
    type === "requests" && requestsOnly ? feedHref({ ...params, page: 1 })
    : feedHref({
        ...params,
        page: 1,
        subject: undefined,
        tag: undefined,
        state: undefined,
        type: type === "all" ? undefined : type,
      });
  // Leaving a state stays among the requests.
  const states = [
    {
      key: "all" as const,
      href: feedHref({
        ...params,
        page: 1,
        state: undefined,
        type: params.state && !(params.subject || params.tag) ? "requests" : params.type,
      }),
    },
    ...(signedIn || forYou ?
      [
        {
          key: "for_you" as const,
          href: feedHref({ page: 1, limit: params.limit, state: "for_you" }),
        },
      ]
    : []),
    ...FEED_STATES.map((state) => ({
      key: state,
      href: feedHref({ ...params, page: 1, type: undefined, state }),
    })),
  ];
  const subjectOptions = [
    {
      key: "all",
      label: t("allSubjects"),
      href: feedHref({ ...params, page: 1, subject: undefined }),
      active: !params.subject,
    },
    ...subjects.map((subject) => ({
      key: subject.id,
      label: subject.name,
      href: feedHref({ ...params, page: 1, type: undefined, subject: subject.slug }),
      active: params.subject === subject.slug,
    })),
  ];

  return (
    <div className="flex flex-col gap-4" data-testid="feed-filters">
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
        {subjects.length > 0 ? (
          <FilterMenu name={t("subject")} label={t("subjectFilterAria")} options={subjectOptions} />
        ) : null}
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

      <ChoiceRow as="nav" aria-label={t("typeAria")}>
        {types.map((type) => (
          <Button key={type} size="sm" variant="choice" asChild>
            <Link
              href={typeHref(type)}
              aria-current={type === current ? "page" : undefined}
              data-testid={`feed-type-${type}`}
            >
              {t(`type.${type}`)}
            </Link>
          </Button>
        ))}
      </ChoiceRow>

      {current === "projects" ? null : (
        <ChoiceRow as="nav" aria-label={t("stateAria")} className="gap-x-5">
          {states.map(({ key, href }) => (
            <Button key={key} size="sm" variant="choiceText" asChild>
              <Link
                href={href}
                aria-current={key === (shown.state ?? "all") ? "page" : undefined}
                data-testid={`feed-state-${key}`}
              >
                {t(`state.${key}`)}
              </Link>
            </Button>
          ))}
        </ChoiceRow>
      )}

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
