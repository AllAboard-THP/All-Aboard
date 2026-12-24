"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { removeContributor } from "@/lib/project-client";
import { useTeamError } from "@/lib/use-team-error";

type Props = {
  projectId: string;
  userId: string;
  name: string;
  /** Cancels an invitation: nothing public changes, so no confirmation. */
  invitation: boolean;
};

/** Owner or admin: cancels an invitation, or removes a co-contributor. */
export function ProjectTeamRemoveButton({ projectId, userId, name, invitation }: Props) {
  const t = useTranslations("projects.team");
  const router = useRouter();
  const mutation = useMutation({
    mutationFn: () => removeContributor(projectId, userId),
    onSuccess: () => router.refresh(),
  });
  const error = useTeamError(mutation.error);

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant={invitation ? "quiet" : "quietDanger"}
        size="sm"
        disabled={mutation.isPending}
        data-testid={invitation ? "project-invitation-cancel" : "project-contributor-remove"}
        aria-label={t(invitation ? "cancelAria" : "removeAria", { name })}
        onClick={() => {
          if (invitation || window.confirm(t("removeConfirm", { name }))) mutation.mutate();
        }}
      >
        {t(invitation ? "cancelCta" : "removeCta")}
      </Button>
      {error ?
        <p className="m-0 text-meta text-destructive" role="alert">
          {error}
        </p>
      : null}
    </div>
  );
}
