"use client";

import type { ProjectSpotApplication } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { StartConversationButton } from "@/components/features/start-conversation-button";
import { useRouter } from "@/i18n/navigation";
import { answerProjectApplication } from "@/lib/project-client";
import { useSpotError } from "@/lib/use-spot-error";

/** Owner: accepts an application, or not (projects.md, slice 16). */
export function ProjectApplicationAnswer({
  projectId,
  application,
}: {
  projectId: string;
  application: ProjectSpotApplication;
}) {
  const t = useTranslations("projects.spots");
  const router = useRouter();
  const { id, applicant } = application;
  const mutation = useMutation({
    mutationFn: (status: "accepted" | "declined") =>
      answerProjectApplication(projectId, id, status),
    onSuccess: () => router.refresh(),
  });
  const error = useSpotError(mutation.error, "applications");

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button
        size="sm"
        variant="soft"
        disabled={mutation.isPending}
        aria-label={t("acceptAria", { name: applicant.displayName })}
        data-testid="project-application-accept"
        onClick={() => {
          if (window.confirm(t("acceptConfirm", { name: applicant.displayName }))) {
            mutation.mutate("accepted");
          }
        }}
      >
        {t("acceptCta")}
      </Button>
      <Button
        size="sm"
        variant="quiet"
        className="not-first:ml-0"
        disabled={mutation.isPending}
        aria-label={t("declineAria", { name: applicant.displayName })}
        data-testid="project-application-decline"
        onClick={() => mutation.mutate("declined")}
      >
        {t("declineCta")}
      </Button>
      <StartConversationButton
        recipientId={applicant.id}
        recipientName={applicant.displayName}
        label={t("writeTo", { name: applicant.displayName })}
        quiet
      />
      {error ?
        <p className="m-0 w-full text-sm text-destructive" role="alert">
          {error}
        </p>
      : null}
    </div>
  );
}
