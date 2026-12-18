import type { Project, Skill } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@allaboard/ui/components/card";

import { ProjectForm } from "@/components/features/project-form";
import { Link } from "@/i18n/navigation";

type Props = { skills: Skill[]; initial?: Project; ownerId: string };

/** Shell of `/projects/new` and `/projects/[id]/edit`. */
export async function ProjectFormPage({ skills, initial, ownerId }: Props) {
  const t = await getTranslations("projects.form");
  return (
    <div className="mx-auto w-full max-w-3xl p-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">{initial ? t("editTitle") : t("newTitle")}</CardTitle>
          <CardDescription>{t("intro")}</CardDescription>
        </CardHeader>
        <CardContent>
          <ProjectForm skills={skills} initial={initial} />
          <p className="mt-5">
            <Link
              href={initial ? `/projects/${initial.id}` : `/users/${ownerId}`}
              className="text-sm font-semibold text-primary hover:underline"
            >
              {t("cancel")}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
