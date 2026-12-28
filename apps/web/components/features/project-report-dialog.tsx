"use client";

import type { ProjectReportReason } from "@allaboard/types";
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
import { NativeCheck } from "@allaboard/ui/components/native-check";
import { Textarea } from "@allaboard/ui/components/textarea";

import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { reportProject } from "@/lib/project-client";

const REASONS: ProjectReportReason[] = ["inappropriate", "spam", "not_theirs", "other"];
/** Same limit as the API. */
const DETAILS_MAX = 1000;

/** "Report this project", for members who are not on the team (projects.md, slice 12). */
export function ProjectReportDialog({ projectId }: { projectId: string }) {
  const t = useTranslations("projects.report");
  const tErrors = useTranslations("errors");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ProjectReportReason | null>(null);
  const [details, setDetails] = useState("");

  const mutation = useMutation({
    mutationFn: (body: { reason: ProjectReportReason; details?: string }) =>
      reportProject(projectId, body),
  });

  const { error } = mutation;
  // The generic texts speak of a chat message and of +1s.
  const errorText =
    !error ? null
    : !(error instanceof ApiRequestError) ? tErrors("unknown")
    : error.code === "already_reported" ? t("already")
    : error.code === "rate_limited" ? t("dailyLimit")
    : tErrors(mapApiError({ status: error.status, body: { error: error.code } }));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setReason(null);
          setDetails("");
          mutation.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="quiet" className="ml-0" data-testid="project-report-open">
          {t("cta")}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} data-testid="project-report-dialog">
        <DialogHeader className="text-left">
          <DialogTitle>{mutation.isSuccess ? t("sent") : t("title")}</DialogTitle>
          <DialogDescription>
            {mutation.isSuccess ? t("sentNote") : t("description")}
          </DialogDescription>
        </DialogHeader>
        {mutation.isSuccess ?
          <div>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("close")}
            </Button>
          </div>
        : <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const text = details.trim();
              if (reason) mutation.mutate({ reason, ...(text ? { details: text } : {}) });
            }}
          >
            <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
              <legend className="mb-2.5 text-sm font-[600]">{t("reasonLabel")}</legend>
              {REASONS.map((value) => (
                <label key={value} className="flex items-center gap-2.5 text-sm">
                  <NativeCheck
                    type="radio"
                    name="project-report-reason"
                    value={value}
                    checked={reason === value}
                    onChange={() => setReason(value)}
                  />
                  {t(`reason.${value}`)}
                </label>
              ))}
            </fieldset>
            <div className="flex flex-col gap-2">
              <Label htmlFor="project-report-details">{t("detailsLabel")}</Label>
              <Textarea
                id="project-report-details"
                rows={3}
                value={details}
                maxLength={DETAILS_MAX}
                onChange={(event) => setDetails(event.target.value)}
              />
            </div>
            {errorText ?
              <p className="m-0 text-sm text-destructive" role="alert">
                {errorText}
              </p>
            : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={!reason || mutation.isPending}>
                {t("submit")}
              </Button>
              <Button type="button" variant="quiet" onClick={() => setOpen(false)}>
                {t("cancel")}
              </Button>
            </div>
          </form>
        }
      </DialogContent>
    </Dialog>
  );
}
