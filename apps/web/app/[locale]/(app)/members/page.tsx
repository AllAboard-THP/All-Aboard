import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription, AlertTitle } from "@allaboard/ui/components/alert";
import { Page } from "@allaboard/ui/components/page-header";

import { MemberSearchContent } from "@/components/features/member-search-content";
import { Link } from "@/i18n/navigation";
import { fetchMemberSearch } from "@/lib/api-server";
import { isMemberSearchReady, memberSearchHref, parseMemberSearchQuery } from "@/lib/member-search";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** `/members?q=`: finds a member by name (Docs/product/member-search.md). */
export default async function MembersPage({ searchParams }: Props) {
  const t = await getTranslations("members");
  const token = (await cookies()).get("access_token")?.value;
  const q = parseMemberSearchQuery(await searchParams);

  if (!token) {
    return (
      <Page>
        <Alert data-testid="members-unauthenticated">
          <AlertTitle>{t("loginRequiredTitle")}</AlertTitle>
          <AlertDescription>
            <p className="m-0">
              {t.rich("loginRequiredDescription", {
                link: (chunks) => (
                  <Link
                    href={`/login?returnTo=${encodeURIComponent(memberSearchHref(q))}`}
                    className="link"
                  >
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          </AlertDescription>
        </Alert>
      </Page>
    );
  }

  if (!q) return <MemberSearchContent query="" outcome={null} />;
  if (!isMemberSearchReady(q)) return <MemberSearchContent query={q} outcome="too_short" />;
  const result = await fetchMemberSearch(token, q);
  return (
    <MemberSearchContent
      query={q}
      outcome={
        result.ok ? result.data
        : result.error === "search_too_short" ? "too_short"
        : result.error === "rate_limited" ? "rate_limited"
        : "failed"
      }
    />
  );
}
