import { getTranslations } from "next-intl/server";

/** Projects hub. Its content is decided later (Docs/product/projects.md, decision 9). */
export default async function ProjectsPage() {
  const t = await getTranslations("projects");
  return (
    <div className="mx-auto w-full max-w-3xl p-6">
      <h1 className="m-0 text-3xl font-semibold text-foreground" data-testid="projects-title">
        {t("title")}
      </h1>
    </div>
  );
}
