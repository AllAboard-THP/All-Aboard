"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { deleteProject } from "@/lib/project-client";

type Props = {
  projectId: string;
  ownerId: string;
  /** Co-contributors who lose the project too: said before deleting. */
  contributors?: number;
};

/** Owner or admin: soft delete, then back to the owner's profile. */
export function ProjectDeleteButton({ projectId, ownerId, contributors = 0 }: Props) {
  const t = useTranslations("projects");
  const tErrors = useTranslations("errors");
  const router = useRouter();

  const mutation = useMutation({
    mutationFn: () => deleteProject(projectId),
    onSuccess: () => {
      router.push(`/users/${ownerId}`);
      router.refresh();
    },
  });

  const error =
    mutation.error instanceof ApiRequestError ?
      tErrors(mapApiError({ status: mutation.error.status, body: { error: mutation.error.code } }))
    : mutation.error ? tErrors("unknown")
    : null;

  return (
    <>
      <Button
        variant="quietDanger"
        disabled={mutation.isPending}
        data-testid="project-delete"
        onClick={() => {
          const question =
            contributors > 0 ?
              t("deleteConfirmTeam", { count: contributors })
            : t("deleteConfirm");
          if (window.confirm(question)) mutation.mutate();
        }}
      >
        {t("deleteCta")}
      </Button>
      {error ?
        <p className="m-0 self-center text-sm text-destructive" role="alert">
          {error}
        </p>
      : null}
    </>
  );
}
