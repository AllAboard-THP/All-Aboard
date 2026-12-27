"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { deleteProjectUpdate } from "@/lib/project-client";
import { useUpdateError } from "@/lib/use-update-error";

/** Its author, the owner or an admin (projects.md, slice 19). */
export function ProjectUpdateDelete({
  projectId,
  updateId,
}: {
  projectId: string;
  updateId: string;
}) {
  const t = useTranslations("projects.updates");
  const router = useRouter();
  const mutation = useMutation({
    mutationFn: () => deleteProjectUpdate(projectId, updateId),
    onSuccess: () => router.refresh(),
  });
  const error = useUpdateError(mutation.error);

  return (
    <>
      <Button
        variant="quietDanger"
        size="sm"
        disabled={mutation.isPending}
        data-testid="project-update-delete"
        onClick={() => {
          if (window.confirm(t("deleteConfirm"))) mutation.mutate();
        }}
      >
        {t("deleteCta")}
      </Button>
      {error ?
        <p className="m-0 w-full text-meta text-destructive" role="alert">
          {error}
        </p>
      : null}
    </>
  );
}
