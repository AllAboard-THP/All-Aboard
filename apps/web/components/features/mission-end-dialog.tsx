"use client";

import type { Mission, MissionApplication } from "@allaboard/types";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@allaboard/ui/components/dialog";
import { NativeCheck } from "@allaboard/ui/components/native-check";

/** `decline` answers everyone left (slice 10). The others end the mission. */
export type MissionEnding = "cancel" | "complete" | "delete" | "decline";

/** Names shown before "and 4 others". */
const NAMES_SHOWN = 3;

type Props = {
  ending: MissionEnding;
  open: boolean;
  mission: Mission;
  applications: MissionApplication[];
  pending: boolean;
  error: string | null;
  onClose: () => void;
  /** `declineWaiting`: when completing, answers the people still waiting first. */
  onConfirm: (ending: MissionEnding, declineWaiting: boolean) => void;
};

/**
 * Before a mission is cancelled, completed or deleted (missions.md, slice 7),
 * which cannot be undone, or before everyone left is answered (slice 10). Says
 * who will be told, and what remains possible.
 */
export function MissionEndDialog({
  ending,
  open,
  mission,
  applications,
  pending,
  error,
  onClose,
  onConfirm,
}: Props) {
  const t = useTranslations("missions.board.ending");
  const locale = useLocale();
  const keepRef = useRef<HTMLButtonElement>(null);
  const [declineWaiting, setDeclineWaiting] = useState(true);

  const waiting = applications.filter((one) => one.status === "pending");
  const notValidated = applications.filter((one) => one.status === "accepted" && !one.validation);
  // Nobody is told about a mission hidden by moderation.
  const told = mission.hidden ? 0 : waiting.length + notValidated.length;

  const names = notValidated.map((one) => one.applicant.displayName);
  const shown =
    names.length > NAMES_SHOWN ?
      [
        ...names.slice(0, NAMES_SHOWN - 1),
        t("others", { count: names.length - NAMES_SHOWN + 1 }),
      ]
    : names;
  const people = new Intl.ListFormat(locale, { type: "conjunction" }).format(shown);

  const lines =
    ending === "delete" ?
      waiting.length > 0 ?
        [t("deleteWaiting", { count: waiting.length }), t("deleteAdvice")]
      : [t("deletePlain")]
    : ending === "decline" ?
      [
        t("declineTold", { count: waiting.length }),
        // Nobody can be accepted once the mission is over.
        ...(mission.status === "completed" ? [] : [t("declineAfter")]),
      ]
    : [
        t("told", { count: told }),
        ...(ending === "complete" && notValidated.length > 0 ?
          [t("notValidated", { people })]
        : []),
        ...(ending === "cancel" && notValidated.some((one) => one.deliverableUrl) ?
          [t("delivered")]
        : []),
        t("final"),
      ];

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent
        showCloseButton={false}
        data-testid="mission-end-dialog"
        onOpenAutoFocus={(event) => {
          // Enter must not end the mission by accident.
          event.preventDefault();
          keepRef.current?.focus();
        }}
      >
        <DialogHeader className="text-left">
          <DialogTitle>{t(`title.${ending}`)}</DialogTitle>
          <DialogDescription asChild>
            <div className="flex flex-col gap-2">
              {lines.map((line) => (
                <p key={line} className="m-0">
                  {line}
                </p>
              ))}
            </div>
          </DialogDescription>
        </DialogHeader>
        {ending === "complete" && waiting.length > 0 && !mission.hidden ?
          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-copy">
            <NativeCheck
              checked={declineWaiting}
              className="mt-0.5"
              disabled={pending}
              data-testid="mission-decline-waiting"
              onChange={(event) => setDeclineWaiting(event.target.checked)}
            />
            <span>{t("declineToo", { count: waiting.length })}</span>
          </label>
        : null}
        {error ?
          <p className="m-0 text-sm text-destructive" role="alert">
            {error}
          </p>
        : null}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {ending === "delete" && waiting.length > 0 ?
            <Button
              disabled={pending}
              data-testid="mission-cancel-instead"
              onClick={() => onConfirm("cancel", false)}
            >
              {t("cancelInstead")}
            </Button>
          : null}
          <Button
            variant={ending === "complete" || ending === "decline" ? "default" : "destructive"}
            disabled={pending}
            data-testid="mission-end-confirm"
            onClick={() =>
              onConfirm(
                ending,
                ending === "complete" && declineWaiting && waiting.length > 0 && !mission.hidden,
              )
            }
          >
            {t(`confirm.${ending}`)}
          </Button>
          <Button
            ref={keepRef}
            variant="quiet"
            className="not-first:ml-0"
            disabled={pending}
            onClick={onClose}
          >
            {t(ending === "complete" || ending === "decline" ? "notYet" : "keep")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
