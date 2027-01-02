"use client";

import type { MissionInvitationsResponse } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { Panel, PanelNote } from "@allaboard/ui/components/panel";
import { Node, Row, RowFooter, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";

import { StartConversationButton } from "@/components/features/start-conversation-button";
import { Link, useRouter } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { cancelMissionInvitation, inviteToMission } from "@/lib/mission-client";

/** People shown before "See the others". */
const SHOWN = 5;

/**
 * On their mission, the author invites people who took part in another one
 * (missions.md, slice 11). Facts and dates, latest first, no ranking.
 */
export function MissionInvitePanel({
  missionId,
  data,
}: {
  missionId: string;
  data: MissionInvitationsResponse;
}) {
  const t = useTranslations("missions.invitations");
  const tErrors = useTranslations("errors");
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const [all, setAll] = useState(false);
  const change = useMutation({
    mutationFn: ({ userId, invite }: { userId: string; invite: boolean }) =>
      invite ? inviteToMission(missionId, userId) : cancelMissionInvitation(missionId, userId),
    onSuccess: () => router.refresh(),
  });
  const error =
    change.error instanceof ApiRequestError ?
      tErrors(mapApiError({ status: change.error.status, body: { error: change.error.code } }))
    : change.error ? tErrors("unknown")
    : null;

  const { items, candidates, blocker } = data;
  const full = blocker === "mission_full";
  // Over, or hidden: nobody joins any more, and the board says who took part.
  if ((blocker && !full) || (items.length === 0 && candidates.length === 0)) return null;
  const shown = all ? candidates : candidates.slice(0, SHOWN);

  return (
    <Panel title={t("title")} description={t("description")} data-testid="mission-invite">
      {full ? <PanelNote>{t("full")}</PanelNote> : null}
      <Rows bare>
        {items.map((one) => (
          <li key={one.person.id}>
            <Row
              data-testid="mission-invited"
              node={<Node on={one.status === "accepted"} />}
              head={
                <RowTitle as="h3">
                  <Link href={`/users/${one.person.id}`}>{one.person.displayName}</Link>
                </RowTitle>
              }
              status={
                <Badge variant={one.status === "pending" ? "info" : "outline"}>
                  {t(`status.${one.status}`)}
                </Badge>
              }
              footer={
                one.status === "pending" ?
                  <RowFooter
                    meta={<span>{t("sentOn", { date: formatDate(one.invitedAt, locale) })}</span>}
                  >
                    <Button
                      size="sm"
                      variant="quiet"
                      disabled={change.isPending}
                      data-testid="mission-invite-cancel"
                      onClick={() => change.mutate({ userId: one.person.id, invite: false })}
                    >
                      {t("cancel")}
                    </Button>
                  </RowFooter>
                : undefined
              }
            />
          </li>
        ))}
        {shown.map((one) => (
          <li key={one.person.id}>
            <Row
              data-testid="mission-candidate"
              node={<Node />}
              head={
                <RowTitle as="h3">
                  <Link href={`/users/${one.person.id}`}>{one.person.displayName}</Link>
                </RowTitle>
              }
              status={one.validated ? <Badge variant="honey">{t("validated")}</Badge> : undefined}
              footer={
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Button
                    size="sm"
                    variant="soft"
                    disabled={change.isPending}
                    aria-label={t("inviteAria", { name: one.person.displayName })}
                    data-testid="mission-invite-send"
                    onClick={() => change.mutate({ userId: one.person.id, invite: true })}
                  >
                    {t("invite")}
                  </Button>
                  <StartConversationButton
                    recipientId={one.person.id}
                    recipientName={one.person.displayName}
                    label={t("writeTo", { name: one.person.displayName })}
                    quiet
                  />
                </div>
              }
            >
              <RowText className="mt-1">{t("tookPart", { title: one.mission.title })}</RowText>
            </Row>
          </li>
        ))}
      </Rows>
      {candidates.length > shown.length ?
        <div className="inset-rule px-(--gutter) py-3">
          <Button size="sm" variant="quiet" onClick={() => setAll(true)}>
            {t("others", { count: candidates.length - shown.length })}
          </Button>
        </div>
      : null}
      {error ?
        <p className="m-0 px-(--gutter) pb-5 text-sm text-destructive" role="alert">
          {error}
        </p>
      : null}
    </Panel>
  );
}
