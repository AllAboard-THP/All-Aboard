"use client";

import type { Skill } from "@allaboard/types";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";

import { SearchField } from "@allaboard/ui/components/search-field";

import { FilterMenu } from "@/components/features/filter-menu";
import { useRouter } from "@/i18n/navigation";
import { MEMBER_SEARCH_MAX, memberSearchHref } from "@/lib/member-search";

type Props = {
  /** What the page shows now. */
  q?: string;
  skill?: string;
  /** Skills to choose from. Empty when they could not be loaded: the name is enough. */
  skills: Skill[];
  placeholder: string;
};

/** "Find a member", by name and by skill: on `/members`, and on `/crew` which leads there. */
export function MemberSearchForm({ q = "", skill, skills, placeholder }: Props) {
  const t = useTranslations("members");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [typed, setTyped] = useState(q);

  // "Back" brings an earlier search, and its words with it.
  useEffect(() => setTyped(q), [q]);

  return (
    <form
      role="search"
      // On a phone the menu goes under the field when both do not fit.
      className="flex flex-wrap items-center gap-2"
      data-testid="member-search-form"
      onSubmit={(event) => {
        event.preventDefault();
        // An empty field takes the name off a search by skill.
        if (typed.trim() || skill) {
          startTransition(() => router.push(memberSearchHref({ q: typed, skill })));
        }
      }}
    >
      <SearchField
        className="min-w-[14rem]"
        name="q"
        value={typed}
        maxLength={MEMBER_SEARCH_MAX}
        onChange={(event) => setTyped(event.target.value)}
        placeholder={placeholder}
        aria-label={t("fieldAria")}
        submitLabel={t("submit")}
        // Not disabled while it loads: the field would lose the focus.
        aria-busy={isPending}
      />
      {skills.length > 0 ?
        <FilterMenu
          name={t("skill")}
          label={t("skillAria")}
          options={[
            { key: "all", label: t("allSkills"), href: memberSearchHref({ q }), active: !skill },
            ...skills.map(({ id, slug, label }) => ({
              key: id,
              label,
              href: memberSearchHref({ q, skill: slug }),
              active: skill === slug,
            })),
          ]}
        />
      : null}
    </form>
  );
}
