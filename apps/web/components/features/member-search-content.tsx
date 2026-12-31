import type { MemberSearchResponse } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Alert, AlertTitle } from "@allaboard/ui/components/alert";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Panel } from "@allaboard/ui/components/panel";
import { Rows } from "@allaboard/ui/components/rows";

import { CrewMemberRow } from "@/components/features/crew-member-row";
import { connectionContextText } from "@/components/features/member-connection";
import { MemberSearchForm } from "@/components/features/member-search-form";
import { Link } from "@/i18n/navigation";

type Props = {
  query: string;
  /** Null before the first search. */
  outcome: MemberSearchResponse | "too_short" | "rate_limited" | "failed" | null;
};

export async function MemberSearchContent({ query, outcome }: Props) {
  const t = await getTranslations("members");
  const found = typeof outcome === "object" ? outcome : null;
  const items = found?.items ?? [];
  const contexts = await Promise.all(
    items.map(({ context }) => (context ? connectionContextText(context) : null)),
  );

  /** Read out after each search: the element stays from one to the next. */
  const summary =
    outcome === "too_short" ? t("tooShort")
    : outcome === "rate_limited" ? t("rateLimited")
    : !found ? null
    : found.pagination.hasMore ? t("more", { count: found.pagination.limit })
    : items.length > 0 ? t("count", { count: items.length })
      // The same text for a name that is unknown, hidden or blocked: never say which.
    : t("nobody");

  return (
    <Page>
      <PageHeader
        back={<Link href="/crew">{t("back")}</Link>}
        title={t("title")}
        titleTestId="members-title"
        description={t("description")}
      />
      <div className="grid gap-4">
        <MemberSearchForm query={query} />
        {outcome === "failed" ?
          <Alert variant="destructive" data-testid="members-error">
            <AlertTitle>{t("failed")}</AlertTitle>
          </Alert>
        : null}
        <p
          role="status"
          className="m-0 max-w-[38rem] text-sm leading-relaxed text-copy empty:hidden"
          data-testid="members-summary"
        >
          {summary}
        </p>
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
    </Page>
  );
}
