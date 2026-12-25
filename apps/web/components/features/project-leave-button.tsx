"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { updateMyContribution } from "@/lib/project-client";
import { useTeamError } from "@/lib/use-team-error";

/** A co-contributor leaves the team (projects.md, slice 9). */
export function ProjectLeaveButton({ projectId, size }: { projectId: string; size?: "sm" }) {
  const t = useTranslations("projects.team");
  const router = useRouter();
  const mutation = useMutation({
    mutationFn: () => updateMyContribution(projectId, { status: "left" }),
    onSuccess: () => router.refresh(),
  });
  const error = useTeamError(mutation.error);

  return (
    <>
      <Button
        variant="quiet"
        size={size}
        disabled={mutation.isPending}
        data-testid="project-leave"
        onClick={() => {
          if (window.confirm(t("leaveConfirm"))) mutation.mutate();
        }}
      >
        {t("leaveCta")}
      </Button>
      {error ?
        <p className="m-0 self-center text-sm text-destructive" role="alert">
          {error}
        </p>
      : null}
    </>
  );
}
