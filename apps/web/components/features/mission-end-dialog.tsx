"use client";

import type { Mission, MissionApplication } from "@allaboard/types";
import { useLocale, useTranslations } from "next-intl";
import { useRef } from "react";

import { Button } from "@allaboard/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@allaboard/ui/components/dialog";

export type MissionEnding = "cancel" | "complete" | "delete";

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
  onConfirm: (ending: MissionEnding) => void;
};

/**
 * Before a mission is cancelled, completed or deleted (missions.md, slice 7):
 * none of them can be undone. Says who will be told, and what remains possible.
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
              onClick={() => onConfirm("cancel")}
            >
              {t("cancelInstead")}
            </Button>
          : null}
          <Button
            variant={ending === "complete" ? "default" : "destructive"}
            disabled={pending}
            data-testid="mission-end-confirm"
            onClick={() => onConfirm(ending)}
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
            {t(ending === "complete" ? "notYet" : "keep")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
