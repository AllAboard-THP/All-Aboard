"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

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

import {
  CONNECTION_NOTE_MAX,
  CONNECTION_NOTE_MIN,
  requestConnection,
} from "@/lib/connection-client";
import { useConnectionError, useConnectionRefresh } from "@/lib/use-connection-change";

type Props = {
  member: { id: string; name: string };
  /** Nothing in common: the note says who asks. */
  noteRequired: boolean;
  /** Names the member where several people can be added. Starts with the label. */
  ariaLabel?: string;
};

/** "Add to my crew": the request, with its note (connections.md, slice 3). */
export function ConnectionRequestDialog({ member, noteRequired, ariaLabel }: Props) {
  const t = useTranslations("crew.dialog");
  const tCrew = useTranslations("crew");
  const refresh = useConnectionRefresh();
  const errorText = useConnectionError();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { name } = member;
  const text = note.trim();

  const mutation = useMutation({
    mutationFn: () => requestConnection(member.id, text),
    onSuccess: ({ state }) => {
      setOpen(false);
      toast.success(tCrew(state === "connected" ? "nowConnected" : "sent", { name }));
      refresh();
    },
  });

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
          aria-label={ariaLabel}
          data-testid="connection-request-open"
        >
          {tCrew("profile.add")}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} data-testid="connection-request-dialog">
        <DialogHeader className="text-left">
          <DialogTitle>{t("title", { name })}</DialogTitle>
          <DialogDescription>{t("description", { name })}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate();
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="connection-note">
              {t(noteRequired ? "noteRequired" : "noteOptional")}
            </Label>
            <Textarea
              id="connection-note"
              rows={3}
              value={note}
              maxLength={CONNECTION_NOTE_MAX}
              aria-describedby="connection-note-hint"
              onChange={(event) => setNote(event.target.value)}
            />
            <p id="connection-note-hint" className="m-0 text-meta text-muted-foreground">
              {t(noteRequired ? "noteRequiredHint" : "noteOptionalHint", {
                min: CONNECTION_NOTE_MIN,
                max: CONNECTION_NOTE_MAX,
              })}
            </p>
          </div>
          {mutation.error ?
            <p className="m-0 text-sm text-destructive" role="alert">
              {errorText(mutation.error)}
            </p>
          : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              disabled={mutation.isPending || (noteRequired && text.length < CONNECTION_NOTE_MIN)}
              data-testid="connection-request-send"
            >
              {t("submit")}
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
