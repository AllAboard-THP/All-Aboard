import type { Project } from "@allaboard/types";
import { useTranslations } from "next-intl";

import { Badge } from "@allaboard/ui/components/badge";
import { PlusOnes } from "@allaboard/ui/components/plus-ones";

type Props = { project: Pick<Project, "voteCount" | "lookingForHelp" | "openSpots"> };

/** For `status`, which takes no room when there is nothing to say. */
export function hasProjectStates(project: Props["project"]): boolean {
  return project.voteCount > 0 || project.lookingForHelp || project.openSpots.length > 0;
}

/** What a project needs, then its +1s: hub card, profile card and `/dashboard/projects`. */
export function ProjectStates({ project }: Props) {
  const t = useTranslations("projects.hub");
  const tVotes = useTranslations("profile.public.projects");
  return (
    // One under the other on a phone: side by side they would crush the title.
    <span className="flex flex-col items-end gap-x-3 sm:flex-row sm:items-baseline">
      {project.lookingForHelp ?
        <Badge data-testid="project-looking-for-help">{t("lookingForHelp")}</Badge>
      : null}
      {project.openSpots.length > 0 ?
        <Badge data-testid="project-spots-state">
          {t("openSpots", { count: project.openSpots.length })}
        </Badge>
      : null}
      {project.voteCount > 0 ?
        <PlusOnes
          className="text-[1.35rem]"
          data-testid="project-item-votes"
          text={tVotes("votes", { count: project.voteCount })}
        />
      : null}
    </span>
  );
}
