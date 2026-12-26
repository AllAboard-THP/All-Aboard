"use client";

import type { OwnedProjectSpot } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { updateProjectSpot } from "@/lib/project-client";
import { useSpotError } from "@/lib/use-spot-error";

/** Owner: closes a spot, or opens it again for 30 days (projects.md, slice 16). */
export function ProjectSpotStatusButton({
  projectId,
  spot,
  status,
}: {
  projectId: string;
  spot: OwnedProjectSpot;
  status: "open" | "closed";
}) {
  const t = useTranslations("projects.spots");
  const router = useRouter();
  const mutation = useMutation({
    mutationFn: () => updateProjectSpot(projectId, spot.id, { status }),
    onSuccess: () => router.refresh(),
  });
  const error = useSpotError(mutation.error, "spots");
  const waiting = spot.applications.length;

  return (
    <>
      <Button
        variant="quiet"
        size="sm"
        disabled={mutation.isPending}
        data-testid={`project-spot-${status}`}
        onClick={() => {
          // Closing turns people away: said when there are some.
          if (status === "open" || waiting === 0 || window.confirm(t("closeConfirm", { count: waiting }))) {
            mutation.mutate();
          }
        }}
      >
        {status === "open" ? t("reopenCta") : t("closeCta")}
      </Button>
      {error ?
        <p className="m-0 w-full text-meta text-destructive" role="alert">
          {error}
        </p>
      : null}
    </>
  );
}
