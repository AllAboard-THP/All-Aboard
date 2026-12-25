import type { Project } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Avatar, AvatarFallback, AvatarImage } from "@allaboard/ui/components/avatar";
import { Badge } from "@allaboard/ui/components/badge";
import { PlusOnes } from "@allaboard/ui/components/plus-ones";
import { Row, RowFooter, RowMeta, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { Link } from "@/i18n/navigation";
import { coverSrc } from "@/lib/project-cover";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length >= 2 ? `${parts[0]![0]}${parts[1]![0]}` : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** One project in the hub: title, summary, owner, skills, +1s, GitHub and demo. */
export async function ProjectHubCard({ project }: { project: Project }) {
  const t = await getTranslations("projects.hub");
  const tRepo = await getTranslations("projects.repo");
  const tVotes = await getTranslations("profile.public.projects");
  const skills = project.skills.map((skill) => skill.label);

  return (
    <Row
      as="article"
      data-testid="project-hub-card"
      head={
        <RowTitle>
          <Link href={`/projects/${project.id}`}>{typesetTitle(project.title)}</Link>
        </RowTitle>
      }
      status={
        project.voteCount > 0 || project.lookingForHelp ?
          <>
            {project.lookingForHelp ?
              <Badge data-testid="project-looking-for-help">{t("lookingForHelp")}</Badge>
            : null}
            {project.voteCount > 0 ?
              <PlusOnes className="text-[1.35rem]" text={tVotes("votes", { count: project.voteCount })} />
            : null}
          </>
        : undefined
      }
      footer={
        <RowFooter
          meta={
            <Link href={`/users/${project.owner.id}`} className="inline-flex items-center gap-2">
              <Avatar className="size-6">
                {project.owner.avatarUrl ?
                  <AvatarImage src={project.owner.avatarUrl} alt="" />
                : null}
                <AvatarFallback className="text-[0.65rem]">
                  {initials(project.owner.displayName)}
                </AvatarFallback>
              </Avatar>
              {project.owner.displayName}
              {project.contributors.length > 0 ?
                <span className="-ml-1" data-testid="project-hub-team">
                  {t("contributors", { count: project.contributors.length })}
                </span>
              : null}
            </Link>
          }
        >
          {skills.length > 0 || project.githubRepoUrl || project.demoUrl ?
            <RowMeta className="facts gap-x-0">
              {skills.length > 0 ? <span>{skills.join(", ")}</span> : null}
              {project.repoProof ?
                <span data-testid="project-hub-verified">
                  <Badge>{tRepo(`badge.${project.repoProof.kind}`)}</Badge>
                </span>
              : project.githubRepoUrl ?
                <span>{t("githubBadge")}</span>
              : null}
              {project.demoUrl ? <span>{t("demoBadge")}</span> : null}
            </RowMeta>
          : null}
        </RowFooter>
      }
    >
      {project.cover ?
        // Under the title and the states: on a phone the three do not fit side by side.
        <div className="flex items-start justify-between gap-4">
          <RowText className="line-clamp-2 min-w-0">{project.summary}</RowText>
          {/* eslint-disable-next-line @next/next/no-img-element -- already sized by the API */}
          <img
            src={coverSrc(project.id, project.cover.version, "thumb")}
            alt=""
            width={480}
            height={270}
            loading="lazy"
            className="mt-2 aspect-video h-auto w-24 shrink-0 rounded-sm bg-background object-cover sm:w-36"
            data-testid="project-hub-cover"
          />
        </div>
      : <RowText className="line-clamp-2">{project.summary}</RowText>}
    </Row>
  );
}
