import type { Project, Skill } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Card, CardContent } from "@allaboard/ui/components/card";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";

import { ProjectForm } from "@/components/features/project-form";
import { Link } from "@/i18n/navigation";
import type { CoverError } from "@/lib/project-cover";

type Props = {
  skills: Skill[];
  initial?: Project;
  coverError?: CoverError;
  canSuggest: boolean;
};

/** Shell of `/projects/new` and `/projects/[id]/edit`. */
export async function ProjectFormPage({ skills, initial, coverError, canSuggest }: Props) {
  const t = await getTranslations("projects.form");
  return (
    <Page>
      <PageHeader
        back={
          <Link
            href={initial ? `/projects/${initial.id}` : "/dashboard/projects"}
           
          >
            {t("cancel")}
          </Link>
        }
        title={initial ? t("editTitle") : t("newTitle")}
        description={t("intro")}
      />
      <Card>
        <CardContent>
          <ProjectForm
            skills={skills}
            initial={initial}
            coverError={coverError}
            canSuggest={canSuggest}
          />
        </CardContent>
      </Card>
    </Page>
  );
}
