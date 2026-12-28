"use client";

import { useTranslations } from "next-intl";

import { Button } from "@allaboard/ui/components/button";
import { Panel } from "@allaboard/ui/components/panel";

import { GithubConnectDialog } from "@/components/features/github-connect-dialog";
import { useRouter } from "@/i18n/navigation";

/** Right after accepting an invitation: GitHub is offered, not asked for (projects.md, slice 15). */
export function ProjectJoinedPanel({ projectId }: { projectId: string }) {
  const t = useTranslations("projects.joined");
  const router = useRouter();

  return (
    <Panel title={t("title")} data-testid="project-joined">
      <div className="flex flex-col gap-4 px-(--gutter) py-5 text-sm leading-relaxed text-copy">
        <p className="m-0 max-w-[38rem]">{t("offer")}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <GithubConnectDialog />
          <Button
            type="button"
            variant="quiet"
            size="sm"
            className="not-first:ml-0"
            data-testid="project-joined-later"
            onClick={() => router.replace(`/projects/${projectId}`, { scroll: false })}
          >
            {t("later")}
          </Button>
        </div>
      </div>
    </Panel>
  );
}
