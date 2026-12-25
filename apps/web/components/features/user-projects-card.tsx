import type { Project } from "@allaboard/types";
import { getTranslations } from "next-intl/server";

import { Badge } from "@allaboard/ui/components/badge";
import { Button } from "@allaboard/ui/components/button";
import { Panel, PanelNote } from "@allaboard/ui/components/panel";
import { PlusOnes } from "@allaboard/ui/components/plus-ones";
import { Row, RowMeta, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { Link } from "@/i18n/navigation";

type Props = {
  /** Whose profile this is: the others' projects are contributions. */
  userId: string;
  items: Project[];
  isOwnProfile: boolean;
};

/** Profile "Projects" card (Docs/product/projects.md). */
export async function UserProjectsCard({ userId, items, isOwnProfile }: Props) {
  const t = await getTranslations("profile.public.projects");
  const tRepo = await getTranslations("projects.repo");
  const tHub = await getTranslations("projects.hub");

  return (
    <Panel
      title={t("title")}
      description={t("description")}
      data-testid="user-projects"
      actions={
        isOwnProfile ?
          <Button size="sm" variant="outline" asChild>
            <Link href="/projects/new" data-testid="project-add">
              {t("addCta")}
            </Link>
          </Button>
        : undefined
      }
    >
      {items.length === 0 ?
        <PanelNote>{isOwnProfile ? t("emptyOwn") : t("empty")}</PanelNote>
      : <Rows bare>
          {items.map((item) => (
            <li key={item.id}>
              <Row
                data-testid="project-item"
                status={
                  item.voteCount > 0 || item.lookingForHelp ?
                    <>
                      {item.lookingForHelp ?
                        <Badge data-testid="project-looking-for-help">{tHub("lookingForHelp")}</Badge>
                      : null}
                      {item.voteCount > 0 ?
                        <PlusOnes
                          className="text-[1.35rem]"
                          data-testid="project-item-votes"
                          text={t("votes", { count: item.voteCount })}
                        />
                      : null}
                    </>
                  : undefined
                }
                head={
                  <RowTitle as="h3">
                    <Link href={`/projects/${item.id}`}>{typesetTitle(item.title)}</Link>
                  </RowTitle>
                }
              >
                <RowText>{item.summary}</RowText>
                {item.skills.length > 0 || item.owner.id !== userId || item.repoProof ?
                  <RowMeta className="mt-1.5">
                    {item.owner.id !== userId ?
                      <span data-testid="project-item-with">
                        {t.rich("with", {
                          owner: () => (
                            <Link href={`/users/${item.owner.id}`} className="link-quiet">
                              {item.owner.displayName}
                            </Link>
                          ),
                        })}
                      </span>
                    : null}
                    {/* The proof is the owner's: on a co-contributor's profile it would mislead. */}
                    {item.repoProof && item.owner.id === userId ?
                      <Badge data-testid="project-item-verified">
                        {tRepo(`badge.${item.repoProof.kind}`)}
                      </Badge>
                    : null}
                    {item.skills.map((skill) => (
                      <span key={skill.id}>{skill.label}</span>
                    ))}
                  </RowMeta>
                : null}
              </Row>
            </li>
          ))}
        </Rows>
      }
    </Panel>
  );
}
