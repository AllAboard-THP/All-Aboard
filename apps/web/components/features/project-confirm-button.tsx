"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { confirmContributor } from "@/lib/project-client";
import { useTeamError } from "@/lib/use-team-error";

type Props = { projectId: string; userId: string; name: string };

/** Owner: "Has contributed", which credits someone who joined through a spot (projects.md, slice 16). */
export function ProjectConfirmButton({ projectId, userId, name }: Props) {
  const t = useTranslations("projects.team");
  const router = useRouter();
  const mutation = useMutation({
    mutationFn: () => confirmContributor(projectId, userId),
    onSuccess: () => router.refresh(),
  });
  const error = useTeamError(mutation.error);

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant="soft"
        disabled={mutation.isPending}
        aria-label={t("confirmAria", { name })}
        data-testid="project-contributor-confirm"
        onClick={() => {
          if (window.confirm(t("confirmConfirm", { name }))) mutation.mutate();
        }}
      >
        {t("confirmCta")}
      </Button>
      {error ?
        <p className="m-0 text-meta text-destructive" role="alert">
          {error}
        </p>
      : null}
    </div>
  );
}
