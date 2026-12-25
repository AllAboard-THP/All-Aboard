"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { removeProjectCover } from "@/lib/project-client";

/** Admin: takes the cover off, the project stays. The owner is told on the edit page. */
export function ProjectCoverRemoveButton({ projectId }: { projectId: string }) {
  const t = useTranslations("projects");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const { mutate, isPending, error } = useMutation({
    mutationFn: () => removeProjectCover(projectId),
    onSuccess: () => router.refresh(),
  });

  return (
    <>
      <Button
        variant="quietDanger"
        disabled={isPending}
        data-testid="project-cover-moderate"
        onClick={() => {
          if (window.confirm(t("coverModerateConfirm"))) mutate();
        }}
      >
        {t("coverModerate")}
      </Button>
      {error ?
        <p className="m-0 self-center text-sm text-destructive" role="alert">
          {error instanceof ApiRequestError ?
            tErrors(mapApiError({ status: error.status, body: { error: error.code } }))
          : tErrors("unknown")}
        </p>
      : null}
    </>
  );
}
