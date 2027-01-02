import type { MemberSearchResponse, Skill } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Alert, AlertTitle } from "@allaboard/ui/components/alert";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Panel } from "@allaboard/ui/components/panel";
import { Rows } from "@allaboard/ui/components/rows";

import { CrewMemberRow } from "@/components/features/crew-member-row";
import { connectionContextText } from "@/components/features/member-connection";
import { MemberSearchForm } from "@/components/features/member-search-form";
import { PagePagination } from "@/components/features/page-pagination";
import { Link } from "@/i18n/navigation";
import { memberSearchHref, type MemberSearchParams } from "@/lib/member-search";

type Props = {
  params: MemberSearchParams;
  skills: Skill[];
  /** Null before the first search. */
  outcome:
    | MemberSearchResponse
    | "too_short"
    | "unknown_skill"
    | "rate_limited"
    | "failed"
    | null;
};

export async function MemberSearchContent({ params, skills, outcome }: Props) {
  const t = await getTranslations("members");
  const { q, page } = params;
  const found = typeof outcome === "object" ? outcome : null;
  const items = found?.items ?? [];
  const contexts = await Promise.all(
    items.map(({ context }) => (context ? connectionContextText(context) : null)),
  );
  const skill = skills.find(({ slug }) => slug === params.skill)?.label ?? params.skill;
  const hasMore = found?.pagination.hasMore ?? false;

  /** What the search gave, without a total when there are several pages. */
  function resultText(): string {
    const count = items.length;
    if (!skill) {
      if (hasMore) return t("more", { count: found!.pagination.limit });
      // The same text for a name that is unknown, hidden or blocked: never say which.
      return count > 0 ? t("count", { count }) : t("nobody");
    }
    if (count > 0) return page > 1 || hasMore ? t("onPage", { count }) : t("count", { count });
    if (page > 1) return t("pageEmpty");
    return q ? t("nobodyBoth", { skill }) : t("nobodySkill", { skill });
  }
  /** Read out after each search: the element stays from one to the next. */
  const summary =
    outcome === "too_short" ? t("tooShort")
    : outcome === "unknown_skill" ? t("unknownSkill")
    : outcome === "rate_limited" ? t("rateLimited")
    : found ? resultText()
    : null;

  return (
    <Page>
      <PageHeader
        back={<Link href="/crew">{t("back")}</Link>}
        title={t("title")}
        titleTestId="members-title"
        description={t("description")}
      />
      <div className="grid gap-4">
        <MemberSearchForm
          q={q}
          skill={params.skill}
          skills={skills}
          placeholder={t("namePlaceholder")}
        />
        {outcome === "failed" ?
          <Alert variant="destructive" data-testid="members-error">
            <AlertTitle>{t("failed")}</AlertTitle>
          </Alert>
        : null}
        <div className="grid max-w-[38rem] gap-1.5 text-sm leading-relaxed text-copy">
          <p role="status" className="m-0 empty:hidden" data-testid="members-summary">
            {summary}
          </p>
          {skill && items.length > 0 ?
            <p className="m-0 text-muted-foreground" data-testid="members-skill-hint">
              {t("skillHint")}
              {q ? null : ` ${t("skillOrder")}`}
            </p>
          : null}
          {skill && found && items.length === 0 && page === 1 ?
            <p className="m-0">
              <Link href="/help/new" className="link">
                {t("askHelp")}
              </Link>
            </p>
          : null}
        </div>
      </div>
      {items.length > 0 ?
        <Panel title={t("results")} data-testid="members-results">
          <Rows bare>
            {items.map(({ member, connection }, index) => {
              const context = contexts[index];
              return (
                <li key={member.id}>
                  <CrewMemberRow
                    testId="members-result"
                    member={member}
                    meta={
                      connection !== "none" || context ?
                        <>
                          {connection !== "none" ?
                            <span data-testid="members-connection" data-state={connection}>
                              {t(`connection.${connection}`)}
                            </span>
                          : null}
                          {context ? <span>{context}</span> : null}
                        </>
                      : undefined
                    }
                  />
                </li>
              );
            })}
          </Rows>
        </Panel>
      : null}
      {skill && found && (page > 1 || hasMore) ?
        <PagePagination
          ariaLabel={t("pagesAria")}
          testId="members-pages"
          summary={t("page", { page })}
          previous={{
            label: t("previous"),
            href: page > 1 ? memberSearchHref({ ...params, page: page - 1 }) : undefined,
          }}
          next={{
            label: t("next"),
            href: hasMore ? memberSearchHref({ ...params, page: page + 1 }) : undefined,
          }}
        />
      : null}
    </Page>
  );
}
