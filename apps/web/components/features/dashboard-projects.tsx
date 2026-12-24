import type { Project } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription } from "@allaboard/ui/components/alert";
import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { PlusOnes } from "@allaboard/ui/components/plus-ones";
import { Row, RowFooter, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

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
    <Page>
      <PageHeader
        title={t("title")}
        description={t("description")}
        meta={
          <Link href={`/users/${userId}`} className="stat-link">
            {t("profileLink")}
          </Link>
        }
        actions={
          <Button asChild>
            <Link href="/projects/new" data-testid="dashboard-project-add">
              {t("addCta")}
            </Link>
          </Button>
        }
      />

      {items === null ?
        <Alert variant="destructive">
          <AlertDescription>{t("loadError")}</AlertDescription>
        </Alert>
      : items.length === 0 ?
        <EmptyState data-testid="dashboard-projects-empty" title={t("empty")} />
      : <Rows>
          {items.map((item) => (
            <li key={item.id}>
              <Row
                data-testid="dashboard-project-item"
                head={
                  <RowTitle>
                    <Link href={`/projects/${item.id}`}>{typesetTitle(item.title)}</Link>
                  </RowTitle>
                }
                status={
                  item.voteCount > 0 || item.lookingForHelp ?
                    <>
                      {item.lookingForHelp ?
                        <Badge data-testid="project-looking-for-help">{tHub("lookingForHelp")}</Badge>
                      : null}
                      {item.voteCount > 0 ?
                        <PlusOnes className="text-[1.35rem]" text={tCard("votes", { count: item.voteCount })} />
                      : null}
                    </>
                  : undefined
                }
                footer={
                  <RowFooter
                    meta={
                      item.skills.length > 0 ?
                        <span>{item.skills.map((skill) => skill.label).join(", ")}</span>
                      : null
                    }
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/help/new?project=${item.id}`} data-testid="project-ask-help">
                          {tHelp("askCta")}
                        </Link>
                      </Button>
                      <Button variant="quiet" size="sm" asChild>
                        <Link href={`/projects/${item.id}/edit`}>{t("editCta")}</Link>
                      </Button>
                      <Button variant="quiet" size="sm" asChild>
                        <Link href={`/projects/${item.id}`}>{t("viewCta")}</Link>
                      </Button>
                    </div>
                  </RowFooter>
                }
              >
                <RowText>{item.summary}</RowText>
              </Row>
            </li>
          ))}
        </Rows>
      }
    </Page>
  );
}
