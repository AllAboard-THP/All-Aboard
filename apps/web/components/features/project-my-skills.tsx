"use client";

import type { Skill } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ProjectSkillPicker } from "@/components/features/project-skill-picker";
import { updateMyContribution } from "@/lib/project-client";
import { useTeamError } from "@/lib/use-team-error";

type Props = { projectId: string; skills: Skill[]; initial: string[] };

/** A co-contributor's own skills on the project, saved on each click (projects.md, slice 10). */
export function ProjectMySkills({ projectId, skills, initial }: Props) {
  const t = useTranslations("projects.team");
  const [ticked, setTicked] = useState(initial);
  const mutation = useMutation({
    mutationFn: (next: string[]) => updateMyContribution(projectId, { skillIds: next }),
    onMutate: (next) => {
      const previous = ticked;
      setTicked(next);
      return previous;
    },
    // Refused: show what is saved, not what was clicked.
    onError: (_error, _next, previous) => setTicked(previous ?? initial),
  });
  const error = useTeamError(mutation.error);

  return (
    <section
      className="surface-card flex flex-col gap-3 px-(--gutter) py-5"
      aria-labelledby="project-my-skills-title"
      data-testid="project-my-skills"
    >
      <h2 id="project-my-skills-title" className="text-heading m-0 text-foreground">
        {t("mySkillsTitle")}
      </h2>
      <ProjectSkillPicker
        legend={t("mySkillsHint")}
        skills={skills}
        value={ticked}
        disabled={mutation.isPending}
        onChange={(next) => mutation.mutate(next)}
      />
      {error ?
        <p className="m-0 text-sm text-destructive" role="alert">
          {error}
        </p>
      : null}
    </section>
  );
}
