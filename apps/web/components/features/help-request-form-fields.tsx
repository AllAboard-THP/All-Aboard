"use client";

import type { Subject } from "@allaboard/types";
import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";
import { Input } from "@allaboard/ui/components/input";
import { Label } from "@allaboard/ui/components/label";
import { NativeCheck } from "@allaboard/ui/components/native-check";
import { NativeSelect } from "@allaboard/ui/components/native-select";
import { Textarea } from "@allaboard/ui/components/textarea";

import { SkillTags } from "@/components/features/skill-tags";

export type HelpRequestFormValues = {
  title: string;
  body: string;
  tagsRaw: string;
  codeSnippet: string;
  codeLanguage: string;
  subjectId: string;
  urgent: boolean;
  educationLevel: string;
};

export function parseTagsRaw(tagsRaw: string): string[] {
  return tagsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function tagsToRaw(tags?: string[]): string {
  return tags?.join(", ") ?? "";
}

export function buildHelpRequestPayload(
  values: HelpRequestFormValues,
  profileEducationLevel?: string,
): Record<string, unknown> {
  const tags = parseTagsRaw(values.tagsRaw);
  const educationLevel =
    values.educationLevel.trim() || profileEducationLevel?.trim() || "";

  return {
    title: values.title.trim(),
    ...(values.body.trim() ? { body: values.body.trim() } : {}),
    ...(tags.length ? { tags } : {}),
    ...(values.codeSnippet.trim()
      ? {
          codeSnippet: values.codeSnippet.trim(),
          codeLanguage: values.codeLanguage.trim() || "plaintext",
        }
      : {}),
    ...(values.subjectId ? { subjectId: values.subjectId } : {}),
    ...(values.urgent ? { urgent: true } : {}),
    ...(educationLevel ? { educationLevel } : {}),
  };
}

type FieldsProps = {
  idPrefix: string;
  values: HelpRequestFormValues;
  onChange: (patch: Partial<HelpRequestFormValues>) => void;
  subjects: Subject[];
  suggestTagsPending?: boolean;
  onSuggestTags?: () => void;
  suggestTagsError?: string | null;
  titlePlaceholder?: string;
  /** Under the title: what it brings up while it is typed. */
  afterTitle?: React.ReactNode;
};

export function HelpRequestFormFields({
  idPrefix,
  values,
  onChange,
  subjects,
  suggestTagsPending = false,
  onSuggestTags,
  suggestTagsError,
  titlePlaceholder,
  afterTitle,
}: FieldsProps) {
  const t = useTranslations("helpForm");
  const tCommon = useTranslations("common");

  const canSuggestTags =
    Boolean(onSuggestTags) &&
    (values.title.trim().length > 0 || values.body.trim().length > 0);

  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-title`}>{t("title")}</Label>
        <Input
          id={`${idPrefix}-title`}
          value={values.title}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder={titlePlaceholder}
        />
        {afterTitle}
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-body`}>{t("body")}</Label>
        <Textarea
          id={`${idPrefix}-body`}
          value={values.body}
          onChange={(e) => onChange({ body: e.target.value })}
          rows={7}
          className="min-h-36"
          placeholder={t("bodyPlaceholder")}
        />
      </div>

      {/* The problem above, its context below. */}
      <div
        role="group"
        aria-labelledby={`${idPrefix}-context`}
        className="mt-1 grid gap-5 border-t border-border pt-6"
      >
        <p id={`${idPrefix}-context`} className="text-heading m-0 text-foreground">
          {t("contextTitle")}{" "}
          <span className="font-normal text-muted-foreground">{t("contextOptional")}</span>
        </p>

        <div className="grid items-start gap-5 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor={`${idPrefix}-subject`}>{t("subject")}</Label>
            <NativeSelect
              id={`${idPrefix}-subject`}
              value={values.subjectId}
              onChange={(e) => onChange({ subjectId: e.target.value })}
            >
              <option value="">{t("subjectPlaceholder")}</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor={`${idPrefix}-tags`}>{t("tags")}</Label>
              {canSuggestTags ? (
                <Button
                  type="button"
                  variant="quiet"
                  size="sm"
                  className="py-0"
                  disabled={suggestTagsPending}
                  onClick={onSuggestTags}
                  data-testid={`${idPrefix}-suggest-tags`}
                >
                  {suggestTagsPending ? tCommon("updating") : t("suggestTags")}
                </Button>
              ) : null}
            </div>
            <Input
              id={`${idPrefix}-tags`}
              value={values.tagsRaw}
              onChange={(e) => onChange({ tagsRaw: e.target.value })}
              placeholder={t("tagsPlaceholder")}
            />
            {suggestTagsError ? (
              <p className="m-0 text-sm text-destructive">{suggestTagsError}</p>
            ) : null}
          </div>
        </div>

        <SkillTags
          tags={parseTagsRaw(values.tagsRaw)}
          onChange={(tags) => onChange({ tagsRaw: tagsToRaw(tags) })}
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor={`${idPrefix}-code-language`}>{t("codeLanguage")}</Label>
            <Input
              id={`${idPrefix}-code-language`}
              value={values.codeLanguage}
              onChange={(e) => onChange({ codeLanguage: e.target.value })}
              placeholder={t("codeLanguagePlaceholder")}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${idPrefix}-education`}>{t("educationLevel")}</Label>
            <Input
              id={`${idPrefix}-education`}
              value={values.educationLevel}
              onChange={(e) => onChange({ educationLevel: e.target.value })}
              placeholder={t("educationLevelPlaceholder")}
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor={`${idPrefix}-code`}>{t("codeSnippet")}</Label>
          <Textarea
            id={`${idPrefix}-code`}
            value={values.codeSnippet}
            onChange={(e) => onChange({ codeSnippet: e.target.value })}
            rows={4}
            placeholder={t("codeSnippetPlaceholder")}
            className="min-h-28 font-mono text-[0.84rem] text-primary md:text-[0.84rem]"
          />
        </div>

        <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-foreground">
          <NativeCheck
            checked={values.urgent}
            onChange={(e) => onChange({ urgent: e.target.checked })}
            data-testid={`${idPrefix}-urgent`}
          />
          {t("urgent")}
        </label>
      </div>
    </>
  );
}
