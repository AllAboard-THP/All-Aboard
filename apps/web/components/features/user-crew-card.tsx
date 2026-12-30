import type { UserConnectionsResponse } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Panel } from "@allaboard/ui/components/panel";
import { Rows } from "@allaboard/ui/components/rows";

import { CrewMemberRow } from "@/components/features/crew-member-row";
import { PagePagination } from "@/components/features/page-pagination";
import { publicUserHref, type PublicUserPageParams } from "@/lib/user-search-params";

type Props = {
  userId: string;
  crew: UserConnectionsResponse;
  params: PublicUserPageParams;
};

/**
 * Profile "Crew" card, for the people in it (connections.md, slice 4). Hidden
 * when there is nobody to show: an empty list would tell that people hide theirs.
 */
export async function UserCrewCard({ userId, crew, params }: Props) {
  const t = await getTranslations("crew");
  const { page, hasMore } = crew.pagination;
  if (crew.items.length === 0 && page === 1) return null;
  const href = (next: number) => publicUserHref(userId, { ...params, crew: next });

  return (
    <Panel title={t("card.title")} description={t("card.description")} data-testid="user-crew">
      <Rows bare>
        {crew.items.map((member) => (
          <li key={member.id}>
            <CrewMemberRow member={member} testId="user-crew-member" />
          </li>
        ))}
      </Rows>
      {page > 1 || hasMore ?
        <div className="px-(--gutter) pb-5">
          <PagePagination
            ariaLabel={t("pagesCrew")}
            summary={t("pages", { page })}
            previous={{ label: t("previous"), href: page > 1 ? href(page - 1) : undefined }}
            next={{ label: t("next"), href: hasMore ? href(page + 1) : undefined }}
          />
        </div>
      : null}
    </Panel>
  );
}
