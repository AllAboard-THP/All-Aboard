"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";

import { SearchField } from "@allaboard/ui/components/search-field";

import { useRouter } from "@/i18n/navigation";
import { MEMBER_SEARCH_MAX, memberSearchHref } from "@/lib/member-search";

/** "Find a member": on `/members`, and on `/crew` which leads there. */
export function MemberSearchForm({ query = "" }: { query?: string }) {
  const t = useTranslations("members");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [typed, setTyped] = useState(query);

  // "Back" brings an earlier search, and its words with it.
  useEffect(() => setTyped(query), [query]);

  return (
    <form
      role="search"
      className="flex"
      data-testid="member-search-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (typed.trim()) startTransition(() => router.push(memberSearchHref(typed)));
      }}
    >
      <SearchField
        name="q"
        value={typed}
        maxLength={MEMBER_SEARCH_MAX}
        onChange={(event) => setTyped(event.target.value)}
        placeholder={t("placeholder")}
        aria-label={t("fieldAria")}
        submitLabel={t("submit")}
        // Not disabled while it loads: the field would lose the focus.
        aria-busy={isPending}
      />
    </form>
  );
}
