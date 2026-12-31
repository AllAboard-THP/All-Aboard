"use client";

import type { Skill } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";

import { PushToggle } from "@/components/features/push-toggle";
import { useRouter } from "@/i18n/navigation";
import { setMissionAlert } from "@/lib/mission-client";
import type { PushState } from "@/lib/use-push";

type Props = {
  skills: Pick<Skill, "id" | "label">[];
  /** Ids of the skills the member already has an alert for. */
  initial: string[];
};

/** The alerts of the member, one skill at a time. Saved at once. */
function useMissionAlerts(initial: string[]) {
  const router = useRouter();
  const [on, setOn] = useState<ReadonlySet<string>>(() => new Set(initial));
  const mutation = useMutation({
    mutationFn: ({ skillId, next }: { skillId: string; next: boolean }) =>
      setMissionAlert(skillId, next),
    onSuccess: (_result, { skillId, next }) => {
      setOn((current) => {
        const changed = new Set(current);
        if (next) changed.add(skillId);
        else changed.delete(skillId);
        return changed;
      });
      router.refresh();
    },
  });
  return {
    on,
    set: (skillId: string, next: boolean) => mutation.mutate({ skillId, next }),
    pending: mutation.isPending,
    failed: mutation.isError,
  };
}

/** Where the alerts will show, and the bell when this browser has no notifications yet. */
function AlertHint() {
  const t = useTranslations("missions.alerts");
  const [push, setPush] = useState<PushState>("hidden");
  const on = push === "on";
  return (
    <p className="m-0 max-w-[38rem] text-sm text-muted-foreground" data-testid="mission-alert-hint">
      {on ? t("push") : t("inApp")}
      {!on && push !== "hidden" ? ` ${t("bell")}` : null}
      {/* Once on, the bell would only turn every notification off. */}
      <span className={on ? "hidden" : "ml-1 inline-flex align-middle"}>
        <PushToggle onStateChange={setPush} />
      </span>
    </p>
  );
}

function AlertError({ shown }: { shown: boolean }) {
  const tErrors = useTranslations("errors");
  return shown ?
      <p className="m-0 text-sm text-destructive" role="alert">
        {tErrors("unknown")}
      </p>
    : null;
}

/** Offered where someone just looked for a mission: "Alert me about React missions". */
export function MissionAlertOffer({ skills, initial }: Props) {
  const t = useTranslations("missions.alerts");
  const alerts = useMissionAlerts(initial);
  const wanted = skills.filter((skill) => alerts.on.has(skill.id));
  const others = skills.filter((skill) => !alerts.on.has(skill.id));
  if (skills.length === 0) return null;

  return (
    <div className="flex flex-col gap-2.5" data-testid="mission-alert-offer">
      {others.length > 0 ?
        <div className="flex flex-wrap gap-2">
          {others.map((skill) => (
            <Button
              key={skill.id}
              size="sm"
              variant="outline"
              // On two lines when the name of the skill is long and the screen narrow.
              className="h-auto min-h-9 max-w-full py-2 text-left leading-snug whitespace-normal"
              disabled={alerts.pending}
              data-testid="mission-alert-on"
              onClick={() => alerts.set(skill.id, true)}
            >
              {t("turnOn", { skill: skill.label })}
            </Button>
          ))}
        </div>
      : null}
      {wanted.map((skill) => (
        <p key={skill.id} className="m-0 flex flex-wrap items-center gap-x-3 text-sm text-copy">
          <span role="status">{t("on", { skill: skill.label })}</span>
          <Button
            size="sm"
            variant="quiet"
            className="not-first:ml-0"
            disabled={alerts.pending}
            aria-label={t("turnOffAria", { skill: skill.label })}
            data-testid="mission-alert-off"
            onClick={() => alerts.set(skill.id, false)}
          >
            {t("turnOff")}
          </Button>
        </p>
      ))}
      {wanted.length > 0 ? <AlertHint /> : null}
      <AlertError shown={alerts.failed} />
    </div>
  );
}

/** On the profile: every skill of the catalogue. */
export function MissionAlertChoices({ skills, initial }: Props) {
  const t = useTranslations("missions.alerts");
  const alerts = useMissionAlerts(initial);
  return (
    <div className="flex flex-col gap-4" data-testid="mission-alert-choices">
      <div role="group" aria-label={t("cardTitle")} className="flex flex-wrap gap-2">
        {skills.map((skill) => {
          const on = alerts.on.has(skill.id);
          return (
            <Button
              key={skill.id}
              type="button"
              size="sm"
              variant="choice"
              className="border-border"
              // Not disabled while saving: the keyboard would lose its place.
              aria-pressed={on}
              onClick={() => alerts.set(skill.id, !on)}
            >
              {skill.label}
            </Button>
          );
        })}
      </div>
      {alerts.on.size > 0 ? <AlertHint /> : null}
      <AlertError shown={alerts.failed} />
    </div>
  );
}
