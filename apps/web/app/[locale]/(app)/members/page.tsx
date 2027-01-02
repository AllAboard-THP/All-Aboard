import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription, AlertTitle } from "@allaboard/ui/components/alert";
import { Page } from "@allaboard/ui/components/page-header";

import { MemberSearchContent } from "@/components/features/member-search-content";
import { Link } from "@/i18n/navigation";
import { fetchMemberSearch, fetchSkills } from "@/lib/api-server";
import {
  isMemberNameReady,
  memberSearchHref,
  parseMemberSearchParams,
  type MemberSearchParams,
} from "@/lib/member-search";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** What the API answers, or why there is nothing to show. Null before the first search. */
async function search(token: string, params: MemberSearchParams) {
  if (!params.q && !params.skill) return null;
  if (params.q && !isMemberNameReady(params.q)) return "too_short";
  const result = await fetchMemberSearch(token, params);
  if (result.ok) return result.data;
  switch (result.error) {
    case "search_too_short":
      return "too_short";
    case "skill_not_found":
      return "unknown_skill";
    case "rate_limited":
      return "rate_limited";
    default:
      return "failed";
  }
}

/** `/members?q=&skill=&page=`: finds a member (Docs/product/member-search.md). */
export default async function MembersPage({ searchParams }: Props) {
  const t = await getTranslations("members");
  const token = (await cookies()).get("access_token")?.value;
  const params = parseMemberSearchParams(await searchParams);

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
                    href={`/login?returnTo=${encodeURIComponent(memberSearchHref(params))}`}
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

  const [outcome, skills] = await Promise.all([search(token, params), fetchSkills()]);
  return (
    <MemberSearchContent
      params={params}
      skills={skills.ok ? skills.data.items : []}
      outcome={outcome}
    />
  );
}
