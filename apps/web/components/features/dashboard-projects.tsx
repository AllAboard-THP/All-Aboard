import type { Project } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription } from "@allaboard/ui/components/alert";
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
  userId: string;
  /** Null when the list could not be loaded. */
  items: Project[] | null;
};

/** `/dashboard/projects`: the viewer's projects, with "Add a project". */
export async function DashboardProjects({ userId, items }: Props) {
  const t = await getTranslations("projects.dashboard");
  const tCard = await getTranslations("profile.public.projects");
  const tHub = await getTranslations("projects.hub");
  const tHelp = await getTranslations("projects.help");

  return (
    <div className="mx-auto w-full max-w-3xl p-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <CardTitle className="text-2xl">{t("title")}</CardTitle>
              <CardDescription>{t("description")}</CardDescription>
            </div>
            <Button asChild>
              <Link href="/projects/new" data-testid="dashboard-project-add">
                {t("addCta")}
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {items === null ?
            <Alert variant="destructive">
              <AlertDescription>{t("loadError")}</AlertDescription>
            </Alert>
          : items.length === 0 ?
            <p className="m-0 text-sm text-muted-foreground" data-testid="dashboard-projects-empty">
              {t("empty")}
            </p>
          : <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-border p-4"
                  data-testid="dashboard-project-item"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/projects/${item.id}`}
                        className="font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {item.title}
                      </Link>
                      {item.voteCount > 0 ?
                        <Badge variant="secondary">{tCard("votes", { count: item.voteCount })}</Badge>
                      : null}
                      {item.lookingForHelp ?
                        <Badge data-testid="project-looking-for-help">{tHub("lookingForHelp")}</Badge>
                      : null}
                    </div>
                    <p className="m-0 text-sm text-muted-foreground">{item.summary}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/help/new?project=${item.id}`} data-testid="project-ask-help">
                        {tHelp("askCta")}
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/projects/${item.id}/edit`}>{t("editCta")}</Link>
                    </Button>
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`/projects/${item.id}`}>{t("viewCta")}</Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          }
          <p className="m-0">
            <Link
              href={`/users/${userId}`}
              className="text-sm font-semibold text-primary hover:underline"
            >
              {t("profileLink")}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
