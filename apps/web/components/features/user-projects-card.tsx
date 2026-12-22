import type { Project } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@allaboard/ui/components/card";

import { Link } from "@/i18n/navigation";

type Props = {
  items: Project[];
  isOwnProfile: boolean;
};

/** Profile "Projects" card (Docs/product/projects.md). */
export async function UserProjectsCard({ items, isOwnProfile }: Props) {
  const t = await getTranslations("profile.public.projects");
  const tHub = await getTranslations("projects.hub");

  return (
    <Card className="mb-6" data-testid="user-projects">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="text-lg">{t("title")}</CardTitle>
            <CardDescription>{t("description")}</CardDescription>
          </div>
          {isOwnProfile ?
            <Button size="sm" asChild>
              <Link href="/projects/new" data-testid="project-add">
                {t("addCta")}
              </Link>
            </Button>
          : null}
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ?
          <p className="m-0 text-sm text-muted-foreground">
            {isOwnProfile ? t("emptyOwn") : t("empty")}
          </p>
        : <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {items.map((item) => (
              <li key={item.id} className="border-l border-border pl-3" data-testid="project-item">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/projects/${item.id}`}
                    className="font-medium text-foreground hover:text-primary hover:underline"
                  >
                    {item.title}
                  </Link>
                  {item.voteCount > 0 ?
                    <Badge variant="secondary" data-testid="project-item-votes">
                      {t("votes", { count: item.voteCount })}
                    </Badge>
                  : null}
                  {item.lookingForHelp ?
                    <Badge data-testid="project-looking-for-help">{tHub("lookingForHelp")}</Badge>
                  : null}
                </div>
                <p className="mt-1 mb-0 text-sm leading-relaxed text-muted-foreground">
                  {item.summary}
                </p>
                {item.skills.length > 0 ?
                  <div className="mt-1 flex flex-wrap gap-1">
                    {item.skills.map((skill) => (
                      <Badge key={skill.id} variant="outline">
                        {skill.label}
                      </Badge>
                    ))}
                  </div>
                : null}
              </li>
            ))}
          </ul>
        }
      </CardContent>
    </Card>
  );
}
