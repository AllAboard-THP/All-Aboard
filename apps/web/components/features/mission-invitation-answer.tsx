"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { answerMissionInvitation } from "@/lib/mission-client";

/** The invited person joins, or says no (missions.md, slice 11). */
export function MissionInvitationAnswer({
  missionId,
  canJoin = true,
}: {
  missionId: string;
  /** False while every place is taken. */
  canJoin?: boolean;
}) {
  const t = useTranslations("missions.invitations");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const answer = useMutation({
    mutationFn: (status: "accepted" | "declined") => answerMissionInvitation(missionId, status),
    // A toast: the invitation can leave the board at the same moment.
    onError: (error) =>
      toast.error(
        error instanceof ApiRequestError ?
          tErrors(mapApiError({ status: error.status, body: { error: error.code } }))
        : tErrors("unknown"),
      ),
    // Also when it is too late: the page then says so.
    onSettled: () => router.refresh(),
  });

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {canJoin ?
        <Button
          size="sm"
          disabled={answer.isPending}
          data-testid="mission-invitation-join"
          onClick={() => answer.mutate("accepted")}
        >
          {t("join")}
        </Button>
      : null}
      <Button
        size="sm"
        variant="quiet"
        className="not-first:ml-0"
        disabled={answer.isPending}
        data-testid="mission-invitation-decline"
        onClick={() => answer.mutate("declined")}
      >
        {t("decline")}
      </Button>
    </div>
  );
}
