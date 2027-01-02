"use client";

import type { Mission, MissionKind, MissionWorkMode, Skill } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert, AlertDescription } from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { Input } from "@allaboard/ui/components/input";
import { Label } from "@allaboard/ui/components/label";
import { NativeSelect } from "@allaboard/ui/components/native-select";
import { Textarea } from "@allaboard/ui/components/textarea";

import { MissionAlertReach } from "@/components/features/mission-alert-reach";
import { useRouter } from "@/i18n/navigation";
import { APP_TIME_ZONE } from "@/lib/app-time-zone";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { createMission, updateMission } from "@/lib/mission-client";
import { MISSION_KINDS } from "@/lib/missions-search-params";

export const GITHUB_REPO_RE =
  /^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}\/?$/;

const WORK_MODES: MissionWorkMode[] = ["remote", "on_site", "hybrid"];
const DETAIL_MAX = 100;

type Props = {
  skills: Skill[];
  /** Edit mode when set. */
  initial?: Mission;
  /** A new mission filled with this one, without its dates (missions.md, slice 11). */
  copyOf?: Mission;
};

/** `2026-11-24T00:00:00.000Z` → `2026-11-24` for a date input. */
function toDateInput(iso?: string): string {
  return iso ? iso.slice(0, 10) : "";
}

/** Date input → ISO at midnight UTC, or null when empty. */
function fromDateInput(value: string): string | null {
  return value ? `${value}T00:00:00.000Z` : null;
}

/** Today in France, like every date of the app: `2026-12-30`. */
function today(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: APP_TIME_ZONE });
}

export function MissionForm({ skills, initial, copyOf }: Props) {
  const t = useTranslations("missions.form");
  const tMissions = useTranslations("missions");
  const tErrors = useTranslations("errors");
  const router = useRouter();

  const source = initial ?? copyOf;
  const [kind, setKind] = useState<MissionKind>(source?.kind ?? "personal_project");
  const [title, setTitle] = useState(source?.title ?? "");
  const [description, setDescription] = useState(source?.description ?? "");
  const [githubRepoUrl, setGithubRepoUrl] = useState(source?.githubRepoUrl ?? "");
  const [compensation, setCompensation] = useState(source?.compensation ?? "");
  const [places, setPlaces] = useState(String(source?.places ?? 1));
  // The dates of a copy are over: only an edit keeps them.
  const [startsAt, setStartsAt] = useState(toDateInput(initial?.startsAt));
  const [endsAt, setEndsAt] = useState(toDateInput(initial?.endsAt));
  // Nothing at first, also on a mission posted before the question existed.
  const [workMode, setWorkMode] = useState<MissionWorkMode | "">(source?.workMode ?? "");
  const [city, setCity] = useState(source?.city ?? "");
  const [workload, setWorkload] = useState(source?.workload ?? "");
  const [applyBy, setApplyBy] = useState(toDateInput(initial?.applyBy));
  const onPlace = workMode === "on_site" || workMode === "hybrid";
  const [skillIds, setSkillIds] = useState<string[]>(
    initial?.skills.map((skill) => skill.id) ??
      // A skill retired since then is not in the form, and would be refused.
      copyOf?.skills
        .map((skill) => skill.id)
        .filter((id) => skills.some((skill) => skill.id === id)) ??
      [],
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const body = {
        kind,
        title: title.trim(),
        description: description.trim(),
        githubRepoUrl: githubRepoUrl.trim() || null,
        compensation: compensation.trim() || null,
        places: Number(places),
        startsAt: fromDateInput(startsAt),
        endsAt: fromDateInput(endsAt),
        ...(workMode ? { workMode } : {}),
        city: onPlace ? city.trim() : null,
        workload: workload.trim() || null,
        applyBy: fromDateInput(applyBy),
        skillIds,
      };
      return initial ? updateMission(initial.id, body) : createMission(body);
    },
    onSuccess: (data) => {
      router.push(`/missions/${data.item.id}`);
      router.refresh();
    },
  });

  function submit() {
    setLocalError(null);
    if (title.trim().length < 3) return setLocalError(t("titleTooShort"));
    if (description.trim().length < 10) return setLocalError(t("descriptionTooShort"));
    if (!workMode) return setLocalError(t("whereMissing"));
    if (onPlace && !city.trim()) return setLocalError(t("cityMissing"));
    if (githubRepoUrl.trim() && !GITHUB_REPO_RE.test(githubRepoUrl.trim())) {
      return setLocalError(t("repoInvalid"));
    }
    const count = Number(places);
    if (!Number.isInteger(count) || count < 1 || count > 500) {
      return setLocalError(t("placesInvalid"));
    }
    if (startsAt && endsAt && endsAt < startsAt) return setLocalError(t("datesInvalid"));
    if (applyBy && endsAt && applyBy > endsAt) return setLocalError(t("applyByAfterEnd"));
    // A new mission would be announced, and closed.
    if (!initial && applyBy && applyBy < today()) return setLocalError(t("applyByPast"));
    mutation.mutate();
  }

  function toggleSkill(id: string) {
    setSkillIds((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id].slice(0, 10),
    );
  }

  const apiError =
    mutation.error instanceof ApiRequestError ?
      tErrors(mapApiError({ status: mutation.error.status, body: { error: mutation.error.code } }))
    : mutation.error ? tErrors("unknown")
    : null;
  const error = localError ?? apiError;

  return (
    <form
      className="flex flex-col gap-5"
      data-testid="mission-form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor="mission-kind">{t("kind")}</Label>
        <NativeSelect
          id="mission-kind"
          value={kind}
          onChange={(event) => setKind(event.target.value as MissionKind)}
        >
          {MISSION_KINDS.map((value) => (
            <option key={value} value={value}>
              {tMissions(`kind.${value}`)}
            </option>
          ))}
        </NativeSelect>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="mission-title">{t("title")}</Label>
        <Input
          id="mission-title"
          value={title}
          maxLength={160}
          onChange={(event) => setTitle(event.target.value)}
        />
        <p className="m-0 text-meta text-muted-foreground">{t("titleHint")}</p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="mission-description">{t("description")}</Label>
        <Textarea
          id="mission-description"
          rows={8}
          value={description}
          maxLength={10000}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="mission-where">{t("where")}</Label>
          <NativeSelect
            id="mission-where"
            value={workMode}
            onChange={(event) => setWorkMode(event.target.value as MissionWorkMode)}
          >
            <option value="" disabled>
              {t("whereChoose")}
            </option>
            {WORK_MODES.map((value) => (
              <option key={value} value={value}>
                {t(`workMode.${value}`)}
              </option>
            ))}
          </NativeSelect>
        </div>
        {onPlace ?
          <div className="grid gap-2">
            <Label htmlFor="mission-city">{t("city")}</Label>
            <Input
              id="mission-city"
              value={city}
              maxLength={DETAIL_MAX}
              aria-describedby="mission-city-hint"
              onChange={(event) => setCity(event.target.value)}
            />
            <p id="mission-city-hint" className="m-0 text-meta text-muted-foreground">
              {t("cityHint")}
            </p>
          </div>
        : null}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="mission-places">{t("places")}</Label>
          <Input
            id="mission-places"
            type="number"
            min={1}
            max={500}
            value={places}
            onChange={(event) => setPlaces(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="mission-compensation">{t("compensation")}</Label>
          <Input
            id="mission-compensation"
            value={compensation}
            maxLength={200}
            placeholder={t("compensationPlaceholder")}
            onChange={(event) => setCompensation(event.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="mission-starts">{t("startsAt")}</Label>
          <Input
            id="mission-starts"
            type="date"
            value={startsAt}
            onChange={(event) => setStartsAt(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="mission-ends">{t("endsAt")}</Label>
          <Input
            id="mission-ends"
            type="date"
            value={endsAt}
            onChange={(event) => setEndsAt(event.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="mission-apply-by">{t("applyBy")}</Label>
          <Input
            id="mission-apply-by"
            type="date"
            value={applyBy}
            onChange={(event) => setApplyBy(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="mission-workload">{t("workload")}</Label>
          <Input
            id="mission-workload"
            value={workload}
            maxLength={DETAIL_MAX}
            placeholder={t("workloadPlaceholder")}
            onChange={(event) => setWorkload(event.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="mission-repo">{t("repo")}</Label>
        <Input
          id="mission-repo"
          type="url"
          value={githubRepoUrl}
          placeholder="https://github.com/owner/repo"
          onChange={(event) => setGithubRepoUrl(event.target.value)}
        />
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
          {/* Only a new mission is announced. */}
          {initial ? null : <MissionAlertReach skillIds={skillIds} />}
        </fieldset>
      : null}

      {error ?
        <Alert variant="destructive" data-testid="mission-form-error">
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
