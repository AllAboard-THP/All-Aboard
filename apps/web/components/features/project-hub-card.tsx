import type { Project } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Avatar, AvatarFallback, AvatarImage } from "@allaboard/ui/components/avatar";
import { Badge } from "@allaboard/ui/components/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@allaboard/ui/components/card";

import { Link } from "@/i18n/navigation";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length >= 2 ? `${parts[0]![0]}${parts[1]![0]}` : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** One project in the hub: title, owner, summary, skills, +1s, GitHub badge. */
export async function ProjectHubCard({ project }: { project: Project }) {
  const t = await getTranslations("projects.hub");
  const tVotes = await getTranslations("profile.public.projects");

  return (
    <Card className="h-full" data-testid="project-hub-card">
      <CardHeader className="gap-2">
        <CardTitle className="text-lg">
          <Link
            href={`/projects/${project.id}`}
            className="text-foreground hover:text-primary hover:underline"
          >
            {project.title}
          </Link>
        </CardTitle>
        <Link
          href={`/users/${project.owner.id}`}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <Avatar className="size-6">
            {project.owner.avatarUrl ?
              <AvatarImage src={project.owner.avatarUrl} alt="" />
            : null}
            <AvatarFallback className="text-[0.65rem]">
              {initials(project.owner.displayName)}
            </AvatarFallback>
          </Avatar>
          <span>{project.owner.displayName}</span>
        </Link>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
          {project.summary}
        </p>
        <div className="flex flex-wrap items-center gap-1">
          {project.lookingForHelp ?
            <Badge data-testid="project-looking-for-help">{t("lookingForHelp")}</Badge>
          : null}
          {project.voteCount > 0 ?
            <Badge variant="secondary">{tVotes("votes", { count: project.voteCount })}</Badge>
          : null}
          {project.githubRepoUrl ?
            <Badge variant="outline">{t("githubBadge")}</Badge>
          : null}
          {project.skills.map((skill) => (
            <Badge key={skill.id} variant="outline">
              {skill.label}
            </Badge>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
