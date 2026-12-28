import type { ProjectUpdate } from "@allaboard/types";
import { useLocale, useTranslations } from "next-intl";

import { Panel } from "@allaboard/ui/components/panel";
import { Row, RowFooter, Rows, RowText } from "@allaboard/ui/components/rows";

import { ProjectUpdateDelete } from "@/components/features/project-update-delete";
import { ProjectUpdateDialog } from "@/components/features/project-update-dialog";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format-datetime";

type Props = {
  projectId: string;
  /** Newest first. */
  updates: ProjectUpdate[];
  viewerId: string;
  /** The owner, or a co-contributor once credited. */
  canPost: boolean;
  /** The owner or an admin. An author can always delete their own. */
  canDeleteAll: boolean;
};

/** Project page, public: how it is going, in the words of the team (projects.md, slice 19). */
export function ProjectUpdates({ projectId, updates, viewerId, canPost, canDeleteAll }: Props) {
  const t = useTranslations("projects.updates");
  const locale = useLocale() as AppLocale;
  const [latest, ...earlier] = updates;
  if (!latest) {
    return canPost ?
        <div>
          <ProjectUpdateDialog projectId={projectId} />
        </div>
      : null;
  }

  function line(update: ProjectUpdate) {
    const own = update.author.id === viewerId;
    return (
      <Row
        data-testid="project-update"
        footer={
          <RowFooter
            meta={
              <>
                <Link href={`/users/${update.author.id}`}>{update.author.displayName}</Link>
                <span>{formatDate(update.createdAt, locale)}</span>
                {update.editedAt ? <span>{t("edited")}</span> : null}
              </>
            }
          >
            {own || canDeleteAll ?
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {own && canPost ?
                  <ProjectUpdateDialog projectId={projectId} update={update} />
                : null}
                <ProjectUpdateDelete projectId={projectId} updateId={update.id} />
              </div>
            : null}
          </RowFooter>
        }
      >
        <RowText className="mt-0 [overflow-wrap:anywhere] whitespace-pre-line">{update.body}</RowText>
      </Row>
    );
  }

  return (
    <Panel
      title={t("title")}
      actions={canPost ? <ProjectUpdateDialog projectId={projectId} /> : undefined}
      data-testid="project-updates"
    >
      <Rows bare>
        <li>{line(latest)}</li>
      </Rows>
      {earlier.length > 0 ?
        <details className="group">
          <summary
            className="mx-(--gutter) mb-5 w-fit cursor-pointer list-none text-sm [&::-webkit-details-marker]:hidden"
            data-testid="project-updates-earlier"
          >
            <span className="link group-open:hidden">
              {t("earlier", { count: earlier.length })}
            </span>
            <span className="link hidden group-open:inline">{t("hideEarlier")}</span>
          </summary>
          <Rows bare className="inset-rule">
            {earlier.map((update) => (
              <li key={update.id}>{line(update)}</li>
            ))}
          </Rows>
        </details>
      : null}
    </Panel>
  );
}
