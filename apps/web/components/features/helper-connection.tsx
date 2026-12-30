"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { ConnectionAnswer } from "@/components/features/connection-actions";
import { ConnectionRequestDialog } from "@/components/features/connection-request-dialog";
import { CONNECTION_QUERY_KEY, fetchConnection } from "@/lib/connection-client";

/**
 * "Add to my crew", next to an answer of a resolved help request, for its
 * author (connections.md, slice 4). Shows nothing until the state is known, and
 * nothing when the viewer cannot ask.
 */
export function HelperConnection({ member }: { member: { id: string; name: string } }) {
  const t = useTranslations("crew.helper");
  const tProfile = useTranslations("crew.profile");
  const { name } = member;
  const { data } = useQuery({
    queryKey: [CONNECTION_QUERY_KEY, member.id],
    queryFn: () => fetchConnection(member.id),
    staleTime: 60_000,
    retry: false,
  });
  if (!data) return null;

  if (data.canRequest) {
    return (
      <ConnectionRequestDialog
        member={member}
        noteRequired={data.noteRequired}
        ariaLabel={t("addAria", { name })}
      />
    );
  }
  const text =
    data.state === "connected" ? t("connected")
    : data.state === "outgoing" ? t("outgoing")
    : data.state === "incoming" ? tProfile(data.ignored ? "ignored" : "incoming", { name })
    : null;
  if (!text) return null;
  return (
    <>
      <span className="text-sm text-copy" data-testid="helper-connection" data-state={data.state}>
        {text}
      </span>
      {data.state === "incoming" ?
        <ConnectionAnswer member={member} ignored={data.ignored} />
      : null}
    </>
  );
}
