"use client";

import type { ProjectUpdate } from "@allaboard/types";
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
import { editProjectUpdate, postProjectUpdate } from "@/lib/project-client";
import { useUpdateError } from "@/lib/use-update-error";

/** Same limits as the API. */
const BODY_MIN = 10;
const BODY_MAX = 500;

type Props = {
  projectId: string;
  /** Absent: a new one. */
  update?: Pick<ProjectUpdate, "id" | "body">;
};

/** The team says how the project is going, or corrects what they wrote (projects.md, slice 19). */
export function ProjectUpdateDialog({ projectId, update }: Props) {
  const t = useTranslations("projects.updates");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const text = body.trim();
  const mutation = useMutation({
    mutationFn: () =>
      update ?
        editProjectUpdate(projectId, update.id, text)
      : postProjectUpdate(projectId, text),
    onSuccess: () => {
      setOpen(false);
      router.refresh();
    },
  });
  const error = useUpdateError(mutation.error);
  const complete = text.length >= BODY_MIN;
  const fieldId = `project-update-${update?.id ?? "new"}`;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        mutation.reset();
        setBody(update?.body ?? "");
      }}
    >
      <DialogTrigger asChild>
        {update ?
          <Button variant="quiet" size="sm" data-testid="project-update-edit">
            {t("editCta")}
          </Button>
        : <Button variant="outline" size="sm" data-testid="project-update-post">
            {t("postCta")}
          </Button>
        }
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        data-testid="project-update-dialog"
      >
        <DialogHeader className="text-left">
          <DialogTitle>{update ? t("editTitle") : t("postCta")}</DialogTitle>
          <DialogDescription>
            {update ? t("editDescription") : t("postDescription")}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (complete) mutation.mutate();
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor={fieldId}>{t("bodyLabel")}</Label>
            <Textarea
              id={fieldId}
              rows={5}
              value={body}
              maxLength={BODY_MAX}
              placeholder={t("bodyPlaceholder")}
              aria-describedby={`${fieldId}-hint`}
              onChange={(event) => setBody(event.target.value)}
            />
            <p id={`${fieldId}-hint`} className="m-0 text-meta text-muted-foreground">
              {t("lengthHint", { min: BODY_MIN, max: BODY_MAX })}
            </p>
          </div>
          {error ?
            <p className="m-0 text-sm text-destructive" role="alert">
              {error}
            </p>
          : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!complete || mutation.isPending}>
              {update ? t("save") : t("publish")}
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
