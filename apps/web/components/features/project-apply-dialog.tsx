"use client";

import type { ProjectSpot } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@allaboard/ui/components/dialog";
import { Label } from "@allaboard/ui/components/label";
import { Textarea } from "@allaboard/ui/components/textarea";

import { useRouter } from "@/i18n/navigation";
import { applyToProjectSpot } from "@/lib/project-client";
import { useSpotError } from "@/lib/use-spot-error";

/** Same limits as the API. */
const MESSAGE_MIN = 10;
const MESSAGE_MAX = 500;

type Props = {
  projectId: string;
  spot: ProjectSpot;
  ownerName: string;
  /** Being accepted withdraws the member's +1: said before the button. */
  hasVoted: boolean;
};

/**
 * Applies to a spot (projects.md, slice 16). An accepted application adds the
 * member at once, so what it makes public is read here.
 */
export function ProjectApplyDialog({ projectId, spot, ownerName, hasVoted }: Props) {
  const t = useTranslations("projects.spots");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const mutation = useMutation({
    mutationFn: () => applyToProjectSpot(projectId, spot.id, message.trim()),
    onSuccess: () => {
      setOpen(false);
      router.refresh();
    },
  });
  const error = useSpotError(mutation.error, "applications");
  const complete = message.trim().length >= MESSAGE_MIN;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) mutation.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={t("applyAria", { title: spot.title })}
          data-testid="project-spot-apply"
        >
          {t("applyCta")}
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        data-testid="project-apply-dialog"
      >
        <DialogHeader className="text-left">
          <DialogTitle>{t("applyTitle")}</DialogTitle>
          <DialogDescription>{spot.title}</DialogDescription>
        </DialogHeader>
        <form
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (complete) mutation.mutate();
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor={`apply-${spot.id}`}>{t("messageLabel", { name: ownerName })}</Label>
            <Textarea
              id={`apply-${spot.id}`}
              rows={4}
              value={message}
              maxLength={MESSAGE_MAX}
              onChange={(event) => setMessage(event.target.value)}
            />
            <p className="m-0 text-meta text-muted-foreground">
              {t("messageHint")} {t("lengthHint", { min: MESSAGE_MIN, max: MESSAGE_MAX })}
            </p>
          </div>
          <div className="text-sm leading-relaxed text-copy" data-testid="project-apply-terms">
            <p className="m-0">{t("ifAccepted")}</p>
            <ul className="mt-1.5 mb-0 flex list-disc flex-col gap-1 pl-5">
              <li>{t("termPublic")}</li>
              <li>{t("termProfile", { name: ownerName })}</li>
              <li>{t("termIntuition")}</li>
              {hasVoted ?
                <li>{t("termVote")}</li>
              : null}
            </ul>
          </div>
          {error ?
            <p className="m-0 text-sm text-destructive" role="alert">
              {error}
            </p>
          : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!complete || mutation.isPending}>
              {t("send")}
            </Button>
            <Button type="button" variant="quiet" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
