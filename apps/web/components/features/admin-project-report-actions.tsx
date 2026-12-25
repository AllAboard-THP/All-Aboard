"use client";

import type { ProjectReportStatus, UpdateAdminProjectReportBody } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { updateAdminProjectReport } from "@/lib/project-client";

type Props = {
  reportId: string;
  status: ProjectReportStatus;
  /** Nothing left to delete, and nothing to look at again. */
  projectDeleted: boolean;
  /** The project still shows the reported cover. */
  canRemoveCover?: boolean;
};

/** Resolve (optionally removing the cover or deleting the project), dismiss or reopen a project report. */
export function AdminProjectReportActions({
  reportId,
  status,
  projectDeleted,
  canRemoveCover = false,
}: Props) {
  const router = useRouter();
  const t = useTranslations("admin.projectReports");
  const tErrors = useTranslations("errors");

  const mutation = useMutation({
    mutationFn: (body: UpdateAdminProjectReportBody) => updateAdminProjectReport(reportId, body),
    onSuccess: () => router.refresh(),
  });

  const { error, isPending } = mutation;
  const errorText =
    !error ? null
    : !(error instanceof ApiRequestError) ? tErrors("unknown")
    : error.code === "already_reported" ? t("reopenConflict")
    : tErrors(mapApiError({ status: error.status, body: { error: error.code } }));

  if (status !== "open" && projectDeleted) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {status === "open" ?
          <>
            <Button
              size="sm"
              variant="soft"
              disabled={isPending}
              data-testid={`admin-project-report-resolve-${reportId}`}
              onClick={() => mutation.mutate({ status: "resolved" })}
            >
              {t("resolve")}
            </Button>
            <Button
              size="sm"
              variant="quiet"
              disabled={isPending}
              data-testid={`admin-project-report-dismiss-${reportId}`}
              onClick={() => mutation.mutate({ status: "dismissed" })}
            >
              {t("dismiss")}
            </Button>
            {canRemoveCover ?
              <Button
                size="sm"
                variant="quietDanger"
                disabled={isPending}
                data-testid={`admin-project-report-cover-${reportId}`}
                onClick={() => {
                  if (!window.confirm(t("removeCoverConfirm"))) return;
                  mutation.mutate({ status: "resolved", removeCover: true });
                }}
              >
                {t("removeCover")}
              </Button>
            : null}
            {projectDeleted ? null : (
              <Button
                size="sm"
                variant="quietDanger"
                disabled={isPending}
                data-testid={`admin-project-report-delete-${reportId}`}
                onClick={() => {
                  if (!window.confirm(t("deleteConfirm"))) return;
                  mutation.mutate({ status: "resolved", deleteProject: true });
                }}
              >
                {t("deleteProject")}
              </Button>
            )}
          </>
        : <Button
            size="sm"
            variant="outline"
            disabled={isPending}
            data-testid={`admin-project-report-reopen-${reportId}`}
            onClick={() => mutation.mutate({ status: "open" })}
          >
            {t("reopen")}
          </Button>
        }
      </div>
      {errorText ?
        <p className="m-0 text-sm text-destructive" role="alert">
          {errorText}
        </p>
      : null}
    </div>
  );
}
