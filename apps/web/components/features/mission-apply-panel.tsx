"use client";

import type { Mission } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert, AlertDescription } from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { Label } from "@allaboard/ui/components/label";
import { Textarea } from "@allaboard/ui/components/textarea";

import { MissionAlertOffer } from "@/components/features/mission-alerts";
import { MissionInvitationAnswer } from "@/components/features/mission-invitation-answer";
import { OwnProofs } from "@/components/features/mission-proofs";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { shownApplicationStatus } from "@/lib/mission-application-status";
import { applyToMission, withdrawMyApplication } from "@/lib/mission-client";
import { useMissionClosedReason } from "@/lib/use-mission-closed-reason";

const MESSAGE_MAX = 2000;

type Props = {
  mission: Mission;
  viewerId: string;
  signedIn?: boolean;
  /** Skills the viewer has an alert for. Null: nothing to offer. */
  alerts?: string[] | null;
};

function useErrorText(error: unknown): string | null {
  const tErrors = useTranslations("errors");
  if (!error) return null;
  if (error instanceof ApiRequestError) {
    return tErrors(mapApiError({ status: error.status, body: { error: error.code } }));
  }
  return tErrors("unknown");
}

/** Apply, see one's application status, or (for the author) jump to the board. */
export function MissionApplyPanel({ mission, viewerId, signedIn = true, alerts = null }: Props) {
  const t = useTranslations("missions");
  const router = useRouter();
  const [message, setMessage] = useState("");

  const apply = useMutation({
    mutationFn: () => applyToMission(mission.id, { message: message.trim() }),
    onSuccess: () => {
      setMessage("");
      router.refresh();
    },
  });
  const withdraw = useMutation({
    mutationFn: () => withdrawMyApplication(mission.id),
    onSuccess: () => router.refresh(),
  });
  const refusal = useErrorText(apply.error);
  const blocked = apply.error instanceof ApiRequestError && apply.error.code === "blocked";
  const applyError = blocked ? t("applyBlocked") : refusal;
  const closedReason = useMissionClosedReason(mission);
  const withdrawError = useErrorText(withdraw.error);

  if (mission.author.id === viewerId) {
    return (
      <div className="flex flex-wrap gap-2" data-testid="mission-author-actions">
        <Button asChild>
          <Link href="/dashboard/missions">{t("manageCta")}</Link>
        </Button>
        {mission.status === "open" || mission.status === "in_progress" ?
          <Button variant="outline" asChild>
            <Link href={`/missions/${mission.id}/edit`}>{t("editCta")}</Link>
          </Button>
        : null}
      </div>
    );
  }

  // Already chosen: no form, and it replaces an answer to an older application.
  if (mission.viewerInvitation) {
    const { canJoin } = mission.viewerInvitation;
    return (
      <div className="flex flex-col gap-3" data-testid="mission-invitation">
        <p className="m-0 max-w-[36rem] text-copy">
          {t(canJoin ? "invitations.invited" : "invitations.invitedFull", {
            author: mission.author.displayName,
          })}
        </p>
        <MissionInvitationAnswer missionId={mission.id} canJoin={canJoin} />
      </div>
    );
  }

  const application = mission.viewerApplication;
  if (application && application.status !== "withdrawn") {
    const accepted = application.status === "accepted";
    const canWithdraw = application.status === "pending" || accepted;
    return (
      <div className="flex flex-col gap-3" data-testid="mission-application-status">
        <p className="m-0 text-sm">
          {t("yourApplication", {
            status: t(`applicationStatus.${shownApplicationStatus(mission, application.status)}`),
          })}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/dashboard/missions">{t("followCta")}</Link>
          </Button>
          {canWithdraw ?
            <Button
              variant="quiet"
              disabled={withdraw.isPending}
              onClick={() => {
                if (!accepted || window.confirm(t("leaveConfirm"))) withdraw.mutate();
              }}
              data-testid="mission-withdraw-application"
            >
              {accepted ? t("leaveMission") : t("withdrawApplication")}
            </Button>
          : null}
        </div>
        {withdrawError ?
          <Alert variant="destructive">
            <AlertDescription>{withdrawError}</AlertDescription>
          </Alert>
        : null}
      </div>
    );
  }

  if (!mission.applicationsOpen) {
    return (
      <div className="flex flex-col gap-4">
        <p className="m-0 text-sm text-muted-foreground" data-testid="mission-closed">
          {closedReason}
        </p>
        {alerts ?
          <MissionAlertOffer
            skills={mission.skills.filter((skill) => skill.active)}
            initial={alerts}
          />
        : null}
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div>
        <Button asChild>
          <Link
            href={`/login?returnTo=${encodeURIComponent(`/missions/${mission.id}`)}`}
            data-testid="mission-sign-in"
          >
            {t("signInToApply")}
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-3"
      data-testid="mission-apply-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (message.trim()) apply.mutate();
      }}
    >
      {mission.viewerProofs ?
        <OwnProofs proofs={mission.viewerProofs} viewerId={viewerId} />
      : null}
      <Label htmlFor="mission-apply-message" className="text-heading mb-1.5">
        {t("applyLabel")}
      </Label>
      <Textarea
        id="mission-apply-message"
        value={message}
        maxLength={MESSAGE_MAX}
        rows={6}
        className="min-h-36"
        placeholder={t("applyPlaceholder")}
        onChange={(event) => setMessage(event.target.value)}
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <Button type="submit" disabled={apply.isPending || !message.trim()}>
          {t("applyCta")}
        </Button>
        {/* Counting only matters when the end is near. */}
        {message.length > MESSAGE_MAX * 0.8 ?
          <span className="text-meta text-muted-foreground tabular-nums">
            {message.length}/{MESSAGE_MAX}
          </span>
        : null}
      </div>
      {applyError ?
        <Alert variant="destructive">
          <AlertDescription>{applyError}</AlertDescription>
        </Alert>
      : null}
    </form>
  );
}
