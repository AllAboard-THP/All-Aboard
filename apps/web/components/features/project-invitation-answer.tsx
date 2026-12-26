"use client";

import type { Skill } from "@allaboard/types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";

import { ProjectSkillPicker } from "@/components/features/project-skill-picker";
import { useRouter } from "@/i18n/navigation";
import { MEMBER_SIGNING_QUERY_KEY } from "@/lib/member-signing-client";
import { updateMyContribution } from "@/lib/project-client";
import { useTeamError } from "@/lib/use-team-error";

type Props = {
  projectId: string;
  /** Skills of the project: the member ticks those they worked with (slice 10). */
  skills: Skill[];
  /** Accepting withdraws the member's +1: said before the button. */
  hasVoted: boolean;
  /** On the project page the answer is the main action; in a list it is one of many. */
  main?: boolean;
};

/** Accept or decline an invitation to contribute (projects.md, slice 9). */
export function ProjectInvitationAnswer({ projectId, skills, hasVoted, main = false }: Props) {
  const t = useTranslations("projects.invitation");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [ticked, setTicked] = useState<string[]>([]);
  const mutation = useMutation({
    mutationFn: (status: "accepted" | "declined") =>
      updateMyContribution(projectId, {
        status,
        ...(status === "accepted" && skills.length > 0 ? { skillIds: ticked } : {}),
      }),
    onSuccess: (result, status) => {
      if (status === "accepted") {
        const offerGithub = result.item.repoCheck?.status === "not_connected";
        if (hasVoted) void queryClient.invalidateQueries({ queryKey: MEMBER_SIGNING_QUERY_KEY });
        // The project page offers GitHub (slice 15), and has the prompt to take back
        // the deposit of the withdrawn +1.
        if (offerGithub || hasVoted) {
          router.push(`/projects/${projectId}${offerGithub ? "?joined=1" : ""}`);
        }
      }
      router.refresh();
    },
  });
  const error = useTeamError(mutation.error);

  return (
    <div className="flex flex-col gap-4" data-testid="project-invitation-answer">
      {skills.length > 0 ?
        <ProjectSkillPicker
          legend={t("skills")}
          skills={skills}
          value={ticked}
          disabled={mutation.isPending}
          onChange={setTicked}
        />
      : null}
      {hasVoted ?
        <p className="m-0 max-w-[38rem] text-sm leading-relaxed text-copy">{t("voteWithdrawn")}</p>
      : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size={main ? "default" : "sm"}
          variant={main ? "default" : "soft"}
          disabled={mutation.isPending}
          data-testid="project-invitation-accept"
          onClick={() => mutation.mutate("accepted")}
        >
          {t("accept")}
        </Button>
        <Button
          size={main ? "default" : "sm"}
          variant="quiet"
          disabled={mutation.isPending}
          data-testid="project-invitation-decline"
          onClick={() => mutation.mutate("declined")}
        >
          {t("decline")}
        </Button>
      </div>
      {error ?
        <p className="m-0 text-sm text-destructive" role="alert">
          {error}
        </p>
      : null}
    </div>
  );
}
