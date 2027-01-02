import type {
  ConnectionMember,
  IncomingConnectionRequest,
  MemberConnection,
  MyConnectionsResponse,
  OutgoingConnectionRequest,
  Skill,
} from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Panel } from "@allaboard/ui/components/panel";
import { Rows } from "@allaboard/ui/components/rows";

import {
  ConnectionAnswer,
  ConnectionCancel,
  ConnectionRemove,
} from "@/components/features/connection-actions";
import { CrewLive, CrewUnseen } from "@/components/features/crew-live";
import { CrewMemberRow } from "@/components/features/crew-member-row";
import { ConnectionNote, connectionContextText } from "@/components/features/member-connection";
import { MemberMenu } from "@/components/features/member-contact";
import { MemberSearchForm } from "@/components/features/member-search-form";
import { PagePagination } from "@/components/features/page-pagination";
import { StartConversationButton } from "@/components/features/start-conversation-button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { crewHref, type CrewList, type CrewPages } from "@/lib/crew-search-params";
import { formatDate } from "@/lib/format-datetime";

type Props = {
  received: MyConnectionsResponse<"incoming">;
  crew: MyConnectionsResponse<"accepted">;
  sent: MyConnectionsResponse<"outgoing">;
  pages: CrewPages;
  /** To search for a member by skill. */
  skills: Skill[];
};

const asMember = ({ id, displayName }: ConnectionMember) => ({ id, name: displayName });

/** `/crew`: requests to answer, the crew, then the requests sent (connections.md, slice 3). */
export async function CrewContent({ received, crew, sent, pages, skills }: Props) {
  const t = await getTranslations("crew");
  const tMembers = await getTranslations("members");
  const locale = (await getLocale()) as AppLocale;
  const date = (iso: string) => formatDate(iso, locale);
  const contexts = await Promise.all(
    received.items.map((item) => (item.context ? connectionContextText(item.context) : null)),
  );

  function pagination(list: CrewList, ariaLabel: string, hasMore: boolean) {
    const page = pages[list];
    if (page === 1 && !hasMore) return null;
    return (
      <div className="px-(--gutter) pb-5">
        <PagePagination
          ariaLabel={ariaLabel}
          summary={t("pages", { page })}
          previous={{
            label: t("previous"),
            href: page > 1 ? crewHref({ ...pages, [list]: page - 1 }) : undefined,
          }}
          next={{
            label: t("next"),
            href: hasMore ? crewHref({ ...pages, [list]: page + 1 }) : undefined,
          }}
        />
      </div>
    );
  }

  const receivedRow = (item: IncomingConnectionRequest, context: string | null) => (
    <CrewMemberRow
      testId="crew-received"
      member={item.member}
      meta={<span>{t("receivedOn", { date: date(item.requestedAt) })}</span>}
      actions={
        <>
          <ConnectionAnswer member={asMember(item.member)} />
          <MemberMenu member={asMember(item.member)} blockedByMe={false} hasRequest />
        </>
      }
    >
      {context ? <p className="m-0 text-sm text-copy">{context}</p> : null}
      {item.note ? <ConnectionNote>{item.note}</ConnectionNote> : null}
    </CrewMemberRow>
  );

  const crewRow = (item: MemberConnection) => (
    <CrewMemberRow
      testId="crew-member"
      member={item.member}
      meta={
        <>
          <span>{t("since", { date: date(item.since) })}</span>
          <CrewUnseen unseen={Boolean(item.unseen)}>
            <Badge data-testid="crew-unseen">{t("unseen")}</Badge>
          </CrewUnseen>
        </>
      }
      actions={
        <>
          <StartConversationButton
            quiet
            label={t("write")}
            ariaLabel={t("writeAria", { name: item.member.displayName })}
            recipientId={item.member.id}
            recipientName={item.member.displayName}
          />
          <ConnectionRemove member={asMember(item.member)} />
        </>
      }
    />
  );

  const sentRow = (item: OutgoingConnectionRequest) => (
    <CrewMemberRow
      testId="crew-sent"
      member={item.member}
      meta={
        <>
          <span>{t("sentOn", { date: date(item.requestedAt) })}</span>
          <Badge variant={item.state === "waiting" ? "info" : "outline"}>{t(item.state)}</Badge>
        </>
      }
      actions={
        item.state === "waiting" ? <ConnectionCancel member={asMember(item.member)} /> : null
      }
    />
  );

  const showReceived = received.items.length > 0 || pages.received > 1;
  const showSent = sent.items.length > 0 || pages.sent > 1;
  const showCrew = crew.items.length > 0 || pages.page > 1;

  return (
    <Page>
      <CrewLive unseen={crew.items.some((item) => item.unseen)} />
      <div className="grid gap-5">
        <PageHeader title={t("title")} titleTestId="crew-title" description={t("description")} />
        <MemberSearchForm skills={skills} placeholder={tMembers("placeholder")} />
      </div>

      {showReceived ?
        <Panel title={t("receivedTitle")} data-testid="crew-received-list">
          <Rows bare>
            {received.items.map((item, index) => (
              <li key={item.member.id}>{receivedRow(item, contexts[index] ?? null)}</li>
            ))}
          </Rows>
          {pagination("received", t("pagesReceived"), received.pagination.hasMore)}
        </Panel>
      : null}

      {showCrew || showReceived || showSent ?
        <Panel
          title={t("crewTitle")}
          empty={showCrew ? undefined : t("crewEmpty")}
          data-testid="crew-list"
        >
          <Rows bare>
            {crew.items.map((item) => (
              <li key={item.member.id}>{crewRow(item)}</li>
            ))}
          </Rows>
          {pagination("page", t("pagesCrew"), crew.pagination.hasMore)}
        </Panel>
      : <EmptyState
          data-testid="crew-empty"
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          action={
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/feed">{t("emptyFeed")}</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/help/new">{t("emptyAsk")}</Link>
              </Button>
            </div>
          }
        />
      }

      {showSent ?
        <Panel title={t("sentTitle")} data-testid="crew-sent-list">
          <Rows bare>
            {sent.items.map((item) => (
              <li key={item.member.id}>{sentRow(item)}</li>
            ))}
          </Rows>
          {pagination("sent", t("pagesSent"), sent.pagination.hasMore)}
        </Panel>
      : null}
    </Page>
  );
}
