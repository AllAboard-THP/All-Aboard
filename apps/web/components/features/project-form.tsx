"use client";

import type { Project, Skill } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert, AlertDescription } from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { Input } from "@allaboard/ui/components/input";
import { Label } from "@allaboard/ui/components/label";
import { Textarea } from "@allaboard/ui/components/textarea";

import { ProjectCoverField } from "@/components/features/project-cover-field";
import { ProjectSuggestion } from "@/components/features/project-suggestion";
import { GITHUB_REPO_RE } from "@/components/features/mission-form";
import { useRouter } from "@/i18n/navigation";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import {
  createProject,
  fetchProjectReadme,
  removeProjectCover,
  updateProject,
  uploadProjectCover,
} from "@/lib/project-client";
import { coverErrorOf, coverSrc, type CoverError } from "@/lib/project-cover";

/** Same limits as the API (`apps/api/src/lib/schemas.ts`). */
const TITLE_MAX = 120;
const SUMMARY_MAX = 280;
const BODY_MAX = 20_000;
const DEMO_URL_MAX = 300;

type Props = {
  skills: Skill[];
  /** Edit mode when set. */
  initial?: Project;
  /** The project was just created, but its cover was refused. */
  coverError?: CoverError;
  /** The AI help is available (projects.md, slice 20). */
  canSuggest?: boolean;
};

export function ProjectForm({ skills, initial, coverError, canSuggest = false }: Props) {
  const t = useTranslations("projects.form");
  const tErrors = useTranslations("errors");
  const router = useRouter();

  const [title, setTitle] = useState(initial?.title ?? "");
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [bodyMarkdown, setBodyMarkdown] = useState(initial?.bodyMarkdown ?? "");
  const [githubRepoUrl, setGithubRepoUrl] = useState(initial?.githubRepoUrl ?? "");
  const [demoUrl, setDemoUrl] = useState(initial?.demoUrl ?? "");
  const [coverVersion, setCoverVersion] = useState(initial?.cover?.version);
  const [coverAlt, setCoverAlt] = useState(initial?.cover?.alt ?? "");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverRefusal, setCoverRefusal] = useState(coverError ?? null);
  const [skillIds, setSkillIds] = useState<string[]>(
    initial?.skills.map((skill) => skill.id) ?? [],
  );
  const [localError, setLocalError] = useState<string | null>(null);
  /** The body comes from GitHub; sent once so the API records the import. */
  const [readmeImported, setReadmeImported] = useState(false);

  const readmeImport = useMutation({
    mutationFn: () => fetchProjectReadme(githubRepoUrl.trim()),
    onSuccess: (data) => {
      setBodyMarkdown(data.markdown);
      setReadmeImported(true);
    },
  });

  function importReadme() {
    setLocalError(null);
    readmeImport.reset();
    if (!GITHUB_REPO_RE.test(githubRepoUrl.trim())) {
      return setLocalError(t("repoInvalid"));
    }
    if (bodyMarkdown.trim() && !window.confirm(t("importReplaceConfirm"))) return;
    readmeImport.mutate();
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const body = {
        title: title.trim(),
        summary: summary.trim(),
        bodyMarkdown: bodyMarkdown.trim() || null,
        githubRepoUrl: githubRepoUrl.trim() || null,
        demoUrl: demoUrl.trim() || null,
        coverAlt: coverAlt.trim() || null,
        skillIds,
        ...(readmeImported ? { readmeImported: true } : {}),
      };
      const { item } = await (initial ? updateProject(initial.id, body) : createProject(body));
      let refusal: CoverError | null = null;
      // The texts first: they are safe whatever happens to the picture.
      if (coverFile) {
        try {
          await uploadProjectCover(item.id, coverFile);
        } catch (error) {
          refusal = coverErrorOf(error instanceof ApiRequestError ? error.code : undefined);
        }
      }
      return { id: item.id, refusal };
    },
    onSuccess: ({ id, refusal }) => {
      if (refusal && initial) {
        setCoverRefusal(refusal);
        return;
      }
      if (refusal) {
        // The project exists: sending this form again would make a second one.
        router.replace(`/projects/${id}/edit?cover=${refusal}`);
        return;
      }
      router.push(`/projects/${id}`);
      router.refresh();
    },
  });

  const coverRemoval = useMutation({
    mutationFn: () => removeProjectCover(initial!.id),
    onSuccess: () => {
      setCoverVersion(undefined);
      setCoverAlt("");
      router.refresh();
    },
  });

  function submit() {
    setLocalError(null);
    setCoverRefusal(null);
    if (title.trim().length < 3) return setLocalError(t("titleTooShort"));
    if (summary.trim().length < 10) return setLocalError(t("summaryTooShort"));
    if (githubRepoUrl.trim() && !GITHUB_REPO_RE.test(githubRepoUrl.trim())) {
      return setLocalError(t("repoInvalid"));
    }
    // The API checks the rest of the address.
    if (demoUrl.trim() && !/^https:\/\//i.test(demoUrl.trim())) {
      return setLocalError(t("demoInvalid"));
    }
    mutation.mutate();
  }

  function toggleSkill(id: string) {
    setSkillIds((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id].slice(0, 10),
    );
  }

  const failure = mutation.error ?? readmeImport.error ?? coverRemoval.error;
  const apiError =
    failure instanceof ApiRequestError ?
      tErrors(mapApiError({ status: failure.status, body: { error: failure.code } }))
    : failure ? tErrors("unknown")
    : null;
  const error = localError ?? apiError;

  return (
    <form
      className="flex flex-col gap-5"
      data-testid="project-form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor="project-title">{t("title")}</Label>
        <Input
          id="project-title"
          value={title}
          maxLength={TITLE_MAX}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="project-summary">{t("summary")}</Label>
        <Textarea
          id="project-summary"
          rows={2}
          value={summary}
          maxLength={SUMMARY_MAX}
          onChange={(event) => setSummary(event.target.value)}
        />
        <p className="m-0 text-meta text-muted-foreground">{t("summaryHint")}</p>
      </div>

      <ProjectCoverField
        savedSrc={initial && coverVersion ? coverSrc(initial.id, coverVersion) : undefined}
        alt={coverAlt}
        onAltChange={setCoverAlt}
        onFileChange={(file) => {
          setCoverFile(file);
          setCoverRefusal(null);
        }}
        onRemove={() => coverRemoval.mutate()}
        removing={coverRemoval.isPending}
        removedByModeration={initial?.coverRemovedByModeration ?? false}
        error={
          coverRefusal ? t("coverNotSaved", { reason: t(`coverError.${coverRefusal}`) }) : null
        }
      />

      <div className="grid gap-2">
        <Label htmlFor="project-repo">{t("repo")}</Label>
        <Input
          id="project-repo"
          type="url"
          value={githubRepoUrl}
          placeholder="https://github.com/owner/repo"
          onChange={(event) => setGithubRepoUrl(event.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-auto min-h-9 max-w-full shrink py-2 leading-snug whitespace-normal"
            disabled={!githubRepoUrl.trim() || readmeImport.isPending}
            data-testid="project-readme-import"
            onClick={importReadme}
          >
            {readmeImport.isPending ? t("importing") : t("importReadme")}
          </Button>
          {readmeImport.isSuccess ?
            <p className="m-0 text-meta text-muted-foreground" role="status">
              {t("imported", { path: readmeImport.data.path })}
            </p>
          : <p className="m-0 text-meta text-muted-foreground">{t("importHint")}</p>}
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="project-demo">{t("demo")}</Label>
        <Input
          id="project-demo"
          type="url"
          value={demoUrl}
          maxLength={DEMO_URL_MAX}
          placeholder="https://"
          onChange={(event) => setDemoUrl(event.target.value)}
        />
        <p className="m-0 text-meta text-muted-foreground">{t("demoHint")}</p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="project-body">{t("body")}</Label>
        <Textarea
          id="project-body"
          rows={14}
          value={bodyMarkdown}
          maxLength={BODY_MAX}
          className="font-mono text-sm"
          onChange={(event) => setBodyMarkdown(event.target.value)}
        />
        <p className="m-0 text-meta text-muted-foreground">{t("bodyHint")}</p>
        {canSuggest ?
          <ProjectSuggestion
            text={bodyMarkdown}
            skills={skills}
            fields={{ summary, skillIds }}
            onFill={(fields) => {
              setSummary(fields.summary);
              setSkillIds(fields.skillIds);
            }}
          />
        : null}
      </div>

      {skills.length > 0 ?
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-2.5 text-sm font-[600]">{t("skills")}</legend>
          <div className="flex flex-wrap gap-2">
            {skills.map((skill) => {
              const selected = skillIds.includes(skill.id);
              return (
                <Button
                  key={skill.id}
                  type="button"
                  size="sm"
                  variant="choice"
                  className="border-border"
                  aria-pressed={selected}
                  onClick={() => toggleSkill(skill.id)}
                >
                  {skill.label}
                </Button>
              );
            })}
          </div>
        </fieldset>
      : null}

      {error ?
        <Alert variant="destructive" data-testid="project-form-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      : null}

      <div>
        <Button type="submit" disabled={mutation.isPending}>
          {initial ? t("save") : t("publish")}
        </Button>
      </div>
    </form>
  );
}
