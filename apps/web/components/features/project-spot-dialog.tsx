"use client";

import type { OwnedProjectSpot, Skill } from "@allaboard/types";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@allaboard/ui/components/dialog";
import { Input } from "@allaboard/ui/components/input";
import { Label } from "@allaboard/ui/components/label";
import { Textarea } from "@allaboard/ui/components/textarea";

import { ProjectSkillPicker } from "@/components/features/project-skill-picker";
import { useRouter } from "@/i18n/navigation";
import { createProjectSpot, updateProjectSpot } from "@/lib/project-client";
import { useSpotError } from "@/lib/use-spot-error";

/** Same limits as the API. */
const TITLE_MIN = 3;
const TITLE_MAX = 80;
const DESCRIPTION_MIN = 10;
const DESCRIPTION_MAX = 500;
const SKILLS_MAX = 5;

type Props = {
  projectId: string;
  /** The catalogue: a project looks for what it does not have. */
  skills: Skill[];
  /** Absent: opens a new spot. */
  spot?: OwnedProjectSpot;
};

/** Owner: opens a spot, or edits one (projects.md, slice 16). */
export function ProjectSpotDialog({ projectId, skills, spot }: Props) {
  const t = useTranslations("projects.spots");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [skillIds, setSkillIds] = useState<string[]>([]);
  const mutation = useMutation({
    mutationFn: () => {
      const body = { title: title.trim(), description: description.trim(), skillIds };
      return spot ?
          updateProjectSpot(projectId, spot.id, body)
        : createProjectSpot(projectId, body);
    },
    onSuccess: () => {
      setOpen(false);
      router.refresh();
    },
  });
  const error = useSpotError(mutation.error, "spots");
  const complete =
    title.trim().length >= TITLE_MIN && description.trim().length >= DESCRIPTION_MIN;
  const id = spot?.id ?? "new";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        mutation.reset();
        setTitle(spot?.title ?? "");
        setDescription(spot?.description ?? "");
        setSkillIds(spot?.skills.map((skill) => skill.id) ?? []);
      }}
    >
      <DialogTrigger asChild>
        {spot ?
          <Button variant="quiet" size="sm" data-testid="project-spot-edit">
            {t("editCta")}
          </Button>
        : <Button variant="outline" data-testid="project-spot-open">
            {t("openCta")}
          </Button>
        }
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        data-testid="project-spot-dialog"
      >
        <DialogHeader className="text-left">
          <DialogTitle>{spot ? t("editTitle") : t("openTitle")}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>
        <form
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (complete) mutation.mutate();
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor={`spot-title-${id}`}>{t("titleLabel")}</Label>
            <Input
              id={`spot-title-${id}`}
              value={title}
              maxLength={TITLE_MAX}
              placeholder={t("titlePlaceholder")}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`spot-description-${id}`}>{t("descriptionLabel")}</Label>
            <Textarea
              id={`spot-description-${id}`}
              rows={4}
              value={description}
              maxLength={DESCRIPTION_MAX}
              onChange={(event) => setDescription(event.target.value)}
            />
            <p className="m-0 text-meta text-muted-foreground">
              {t("lengthHint", { min: DESCRIPTION_MIN, max: DESCRIPTION_MAX })}
            </p>
          </div>
          {skills.length > 0 ?
            <ProjectSkillPicker
              legend={t("skillsLabel", { max: SKILLS_MAX })}
              skills={skills}
              value={skillIds}
              max={SKILLS_MAX}
              onChange={setSkillIds}
            />
          : null}
          {error ?
            <p className="m-0 text-sm text-destructive" role="alert">
              {error}
            </p>
          : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!complete || mutation.isPending}>
              {spot ? t("save") : t("publish")}
            </Button>
            <Button type="button" variant="quiet" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
