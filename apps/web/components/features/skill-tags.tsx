"use client";

import type { Skill, SkillsResponse } from "@allaboard/types";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { Button } from "@allaboard/ui/components/button";
import { ChoiceRow } from "@allaboard/ui/components/choice-row";

async function fetchSkills(): Promise<Skill[]> {
  const res = await fetch("/api/skills");
  if (!res.ok) throw new Error(`Skills ${res.status}`);
  return ((await res.json()) as SkillsResponse).items;
}

const names = (skill: Skill) => [skill.slug.toLowerCase(), skill.label.toLowerCase()];

/**
 * Skills of the catalogue, one click away from the tags of a request: they lead
 * it to members who have them (help-requests.md). Free tags stay possible.
 */
export function SkillTags({
  tags,
  onChange,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
}) {
  const t = useTranslations("helpForm");
  const hintId = useId();
  const { data: skills = [] } = useQuery({
    queryKey: ["skills-catalog"],
    queryFn: fetchSkills,
    staleTime: 300_000,
    retry: false,
  });
  if (skills.length === 0) return null;

  const chosen = (skill: Skill) => tags.some((tag) => names(skill).includes(tag.toLowerCase()));
  return (
    <div className="grid grid-cols-1 gap-2" data-testid="skill-tags">
      <p id={hintId} className="m-0 text-sm text-muted-foreground">
        {t("skillTagsHint")}
      </p>
      <ChoiceRow role="group" aria-labelledby={hintId}>
        {skills.map((skill) => {
          const on = chosen(skill);
          return (
            <Button
              key={skill.id}
              type="button"
              size="sm"
              variant="choice"
              aria-pressed={on}
              onClick={() =>
                onChange(
                  on ? tags.filter((tag) => !names(skill).includes(tag.toLowerCase()))
                  : [...tags, skill.slug],
                )
              }
            >
              {skill.label}
            </Button>
          );
        })}
      </ChoiceRow>
    </div>
  );
}
