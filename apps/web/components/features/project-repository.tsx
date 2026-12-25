import type { Project } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";

import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";

/**
 * Under "Continue on GitHub" (projects.md, slice 14): what the badge means, and
 * what GitHub says of the repository.
 */
export async function ProjectRepositoryInfo({
  project,
  locale,
}: {
  project: Project;
  locale: AppLocale;
}) {
  const t = await getTranslations("projects.repo");
  const { repository, repoProof } = project;
  const facts =
    repository ?
      [
        repository.language,
        repository.lastActivityAt &&
          t("lastActivity", { date: formatDate(repository.lastActivityAt, locale) }),
        repository.license && t("license", { license: repository.license }),
        repository.archived && t("archived"),
        repository.forkOf && t("forkOf", { name: repository.forkOf }),
      ].filter((fact): fact is string => Boolean(fact))
    : [];
  if (!repoProof && facts.length === 0) return null;

  return (
    <div className="mt-3 flex flex-col gap-1.5" data-testid="project-repository">
      {facts.length > 0 ?
        <p className="facts m-0 text-meta text-muted-foreground" data-testid="project-repo-facts">
          {facts.map((fact) => (
            <span key={fact} className="break-words">
              {fact}
            </span>
          ))}
        </p>
      : null}
      {repoProof ?
        <div className="mt-1.5 flex flex-col gap-0.5" data-testid="project-repo-proof">
          <p className="facts m-0 text-meta text-muted-foreground">
            <Badge>{t(`badge.${repoProof.kind}`)}</Badge>
            <span>{t("since", { date: formatDate(repoProof.verifiedAt, locale) })}</span>
          </p>
          <p className="m-0 text-sm leading-relaxed text-copy">
            {repoProof.kind === "owner" ?
              t("meansOwner", { name: project.owner.displayName })
            : t("meansContributor", {
                name: project.owner.displayName,
                count: repoProof.commitCount ?? 1,
              })}
          </p>
        </div>
      : null}
    </div>
  );
}
