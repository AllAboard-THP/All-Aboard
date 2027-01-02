"use client";

import type { Skill, SuggestProjectResponse } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button } from "@allaboard/ui/components/button";

import { ApiRequestError } from "@/lib/map-api-error";
import { suggestProject } from "@/lib/project-client";

/** Same limits as the API. */
const TEXT_MIN = 100;
const SKILLS_MAX = 10;

type Fields = { summary: string; skillIds: string[] };

type Props = {
  /** The description, imported or typed. */
  text: string;
  skills: Skill[];
  /** What the suggestion fills. */
  fields: Fields;
  onFill: (fields: Fields) => void;
};

type Result = { message: string; before: Fields | null };

/**
 * AI help (projects.md, slice 20): on a click, the description is sent to Claude,
 * which proposes a summary and skills. The member reads them, then publishes.
 */
export function ProjectSuggestion({ text, skills, fields, onFill }: Props) {
  const t = useTranslations("projects.form.suggest");
  const locale = useLocale() === "en" ? "en" : "fr";
  const [result, setResult] = useState<Result | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  function fill(suggestion: SuggestProjectResponse) {
    const current = fields.summary.trim();
    const proposed = suggestion.summary !== current ? suggestion.summary : null;
    const filled =
      proposed !== null &&
      (!current || window.confirm(t("replaceConfirm", { summary: proposed })));
    const found = suggestion.skillIds.filter((id) => skills.some((skill) => skill.id === id));
    // Added to the ticked ones, never in their place.
    const added = found
      .filter((id) => !fields.skillIds.includes(id))
      .slice(0, Math.max(0, SKILLS_MAX - fields.skillIds.length));
    const count = added.length;

    let message: string;
    if (filled) message = count > 0 ? t("both", { count }) : t("summaryOnly");
    else if (count > 0) {
      message = suggestion.summary === null ? t("skillsOnly", { count }) : t("skillsKept", { count });
    } else {
      message = suggestion.summary === null && found.length === 0 ? t("nothing") : t("kept");
    }
    const changed = filled || count > 0;
    if (changed) {
      onFill({
        summary: filled ? proposed : fields.summary,
        skillIds: [...fields.skillIds, ...added],
      });
    }
    setResult({ message, before: changed ? fields : null });
  }

  const mutation = useMutation({
    mutationFn: () => suggestProject({ text: text.trim(), locale }),
    onMutate: () => setResult(null),
    onSuccess: fill,
  });

  const tooShort = text.trim().length < TEXT_MIN;
  const limited = mutation.error instanceof ApiRequestError && mutation.error.status === 429;

  return (
    <div className="grid gap-2" data-testid="project-suggestion">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          ref={button}
          type="button"
          variant="outline"
          size="sm"
          className="h-auto min-h-9 max-w-full shrink py-2 leading-snug whitespace-normal"
          disabled={tooShort || mutation.isPending}
          aria-describedby="project-suggestion-notice"
          onClick={() => mutation.mutate()}
        >
          {mutation.isPending ? t("pending") : t("cta")}
        </Button>
        {tooShort && !result ?
          <p className="m-0 text-meta text-muted-foreground">{t("tooShort", { min: TEXT_MIN })}</p>
        : null}
        {/* Always there, so that screen readers announce what comes in. */}
        <p className="m-0 text-meta" role="status">
          {result?.message}
        </p>
        {result?.before ?
          <Button
            type="button"
            variant="quiet"
            size="sm"
            className="not-first:ml-0"
            onClick={() => {
              onFill(result.before!);
              setResult(null);
              button.current?.focus();
            }}
          >
            {t("undo")}
          </Button>
        : null}
      </div>
      {mutation.isError ?
        <p className="m-0 text-sm text-destructive" role="alert">
          {limited ? t("limit") : t("failed")}
        </p>
      : null}
      <p id="project-suggestion-notice" className="m-0 text-meta text-muted-foreground">
        {t("notice")}
      </p>
    </div>
  );
}
