"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { withdrawProjectApplication } from "@/lib/project-client";
import { useSpotError } from "@/lib/use-spot-error";

type Props = { projectId: string; spotId: string; spotTitle: string };

/** The member takes their application back. They can apply again (projects.md, slice 16). */
export function ProjectApplicationWithdraw({ projectId, spotId, spotTitle }: Props) {
  const t = useTranslations("projects.spots");
  const router = useRouter();
  const mutation = useMutation({
    mutationFn: () => withdrawProjectApplication(projectId, spotId),
    onSuccess: () => router.refresh(),
  });
  const error = useSpotError(mutation.error, "applications");

  return (
    <>
      <Button
        variant="quiet"
        size="sm"
        className="not-first:ml-0"
        disabled={mutation.isPending}
        aria-label={t("withdrawAria", { title: spotTitle })}
        data-testid="project-application-withdraw"
        onClick={() => mutation.mutate()}
      >
        {t("withdrawCta")}
      </Button>
      {error ?
        <p className="m-0 w-full text-sm text-destructive" role="alert">
          {error}
        </p>
      : null}
    </>
  );
}
