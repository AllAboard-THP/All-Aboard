"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";

import { useRouter } from "@/i18n/navigation";
import { setMissionHidden } from "@/lib/mission-client";

/** Admin: hides a mission, or shows it again (missions.md, slice 2). */
export function MissionHideButton({ missionId, hidden }: { missionId: string; hidden: boolean }) {
  const t = useTranslations("missions.moderation");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const mutation = useMutation({
    mutationFn: () => setMissionHidden(missionId, !hidden),
    onSuccess: () => router.refresh(),
  });

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        size="sm"
        variant={hidden ? "outline" : "quietDanger"}
        disabled={mutation.isPending}
        data-testid={hidden ? "mission-show" : "mission-hide"}
        onClick={() => {
          if (hidden || window.confirm(t("hideConfirm"))) mutation.mutate();
        }}
      >
        {hidden ? t("showCta") : t("hideCta")}
      </Button>
      {mutation.isError ?
        <p className="m-0 text-meta text-destructive" role="alert">
          {tErrors("unknown")}
        </p>
      : null}
    </div>
  );
}
