import type { FeedProject } from "@allaboard/types";
import { FolderGit2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Row, RowFooter, RowMeta, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import type { PostCardLabels } from "@/components/features/post-card";
import { hasProjectStates, ProjectStates } from "@/components/features/project-states";
import { Link } from "@/i18n/navigation";
import { excerpt } from "@/lib/excerpt";

type Props = {
  item: FeedProject;
  labels: Pick<PostCardLabels, "author" | "formatDate">;
};

/** The line of a project in the feed (projects.md, slices 18 and 19), built like the one of a request. */
export function FeedProjectCard({ item: { project, news }, labels }: Props) {
  const t = useTranslations("feed.project");
  // One open spot, which is the news: the state would say it a second time.
  const states =
    news.kind === "spot" && project.openSpots.length === 1 ? { ...project, openSpots: [] } : project;

  return (
    <Row
      as="article"
      data-testid="feed-project"
      node={
        // The column keeps the width of the ring of requests, so that titles line up.
        <span className="flex w-[0.58rem] justify-center text-muted-foreground">
          <FolderGit2 aria-hidden className="size-4 shrink-0 translate-y-[3px]" strokeWidth={1.75} />
        </span>
      }
      status={hasProjectStates(states) ? <ProjectStates project={states} /> : undefined}
      head={
        <RowMeta className="mb-1">
          <b data-testid="feed-project-kind">{t(`kind.${news.kind}`)}</b>
        </RowMeta>
      }
      footer={
        <RowFooter
          meta={
            <>
              <span>{labels.author(news.person.displayName)}</span>
              <span>{labels.formatDate(news.date)}</span>
              {project.skills.length > 0 ?
                // The project page shows them on a phone.
                <span className="max-sm:hidden">
                  {project.skills.map((skill) => skill.label).join(", ")}
                </span>
              : null}
            </>
          }
        />
      }
    >
      <RowTitle>
        <Link href={`/projects/${project.id}`}>{typesetTitle(project.title)}</Link>
      </RowTitle>
      <RowText>
        {news.kind === "spot" ? t("spotTitle", { title: news.text }) : excerpt(news.text, 220)}
      </RowText>
    </Row>
  );
}
