import type { Subject } from "@allaboard/types";
import { ArrowRightIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { HoneycombCell } from "@allaboard/ui/components/subject";

import { SubjectRequestExploreCard } from "@/components/features/subject-request-explore-card";
import { Link } from "@/i18n/navigation";

type Props = {
  subjects: Subject[];
  error: string | null;
};

export async function ExploreContent({ subjects, error }: Props) {
  const t = await getTranslations("explore");
  const busiest = Math.max(1, ...subjects.map((subject) => subject.postsCount));

  return (
    <Page>
      <PageHeader title={t("title")} description={t("description")} />

      {error ? (
        <Alert variant="destructive" data-testid="explore-ssr-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {!error && subjects.length === 0 ? (
        <section aria-label={t("sectionAria")}>
          <EmptyState
            className="mb-4"
            data-testid="explore-empty"
            title={t("emptyTitle")}
            description={t("emptyDescription")}
          />
          <ul className="surface-card m-0 list-none p-0">
            <SubjectRequestExploreCard />
          </ul>
        </section>
      ) : null}

      {!error && subjects.length > 0 ? (
        <section aria-label={t("sectionAria")}>
          <ul
            className="surface-card cell-grid m-0 list-none grid-cols-1 p-0 sm:auto-rows-fr sm:grid-cols-2"
            data-testid="explore-subject-grid"
          >
            {subjects.map((subject) => (
              <li key={subject.id} data-testid={`explore-subject-${subject.slug}`}>
                <Link
                  href={`/subjects/${subject.slug}`}
                  className="group flex h-full items-start gap-4 px-(--gutter) py-5 transition-colors duration-300 hover:bg-accent"
                  aria-label={t("cardLinkAria", { name: subject.name })}
                >
                  <HoneycombCell
                    color={subject.accentColor}
                    level={(0.7 * subject.postsCount) / busiest}
                  >
                    <span className="text-[1.05rem] font-[560] tabular-nums">
                      {subject.postsCount}
                    </span>
                  </HoneycombCell>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center justify-between gap-3 text-subheading font-[560] text-foreground transition-colors duration-300 group-hover:text-primary">
                      {subject.name}
                      <ArrowRightIcon
                        className="size-4 shrink-0 text-muted-foreground transition-colors duration-300 group-hover:text-primary"
                        strokeWidth={1.6}
                        aria-hidden
                      />
                    </span>
                    <span className="sr-only">{t("postsCount", { count: subject.postsCount })}</span>
                    {subject.description ? (
                      <span className="mt-1 line-clamp-2 text-sm leading-relaxed text-pretty text-muted-foreground">
                        {subject.description}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
            <SubjectRequestExploreCard />
          </ul>
        </section>
      ) : null}
    </Page>
  );
}
