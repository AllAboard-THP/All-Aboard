"use client";

import type { Skill } from "@allaboard/types";

import { Button } from "@allaboard/ui/components/button";

type Props = {
  legend: string;
  skills: Skill[];
  /** Ids of the ticked skills. */
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  /** No more than this many ticked. */
  max?: number;
};

/** Skills a co-contributor worked with (projects.md, slice 10), or a spot wants (slice 16). */
export function ProjectSkillPicker({ legend, skills, value, onChange, disabled, max }: Props) {
  return (
    <fieldset
      className="m-0 min-w-0 border-0 p-0"
      disabled={disabled}
      data-testid="project-skill-picker"
    >
      <legend className="mb-2 p-0 text-sm text-muted-foreground">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {skills.map((skill) => {
          const selected = value.includes(skill.id);
          return (
            <Button
              key={skill.id}
              type="button"
              size="sm"
              variant="choice"
              className="border-border"
              aria-pressed={selected}
              disabled={!selected && max !== undefined && value.length >= max}
              onClick={() =>
                onChange(selected ? value.filter((id) => id !== skill.id) : [...value, skill.id])
              }
            >
              {skill.label}
            </Button>
          );
        })}
      </div>
    </fieldset>
  );
}
