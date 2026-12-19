"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@allaboard/ui/components/button";

import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { voteForProject, withdrawProjectVote } from "@/lib/project-client";

type Props = {
  projectId: string;
  initialCount: number;
  initialVoted: boolean;
  /** The owner sees the count, not the button. */
  isOwner: boolean;
};

/** +1 on a project (Docs/product/projects.md, slice 3). Postgres only for now. */
export function ProjectVotePanel({ projectId, initialCount, initialVoted, isOwner }: Props) {
  const t = useTranslations("projects.vote");
  const tErrors = useTranslations("errors");
  const [count, setCount] = useState(initialCount);
  const [voted, setVoted] = useState(initialVoted);

  const mutation = useMutation({
    mutationFn: async () => {
      if (voted) {
        await withdrawProjectVote(projectId);
        return { voteCount: Math.max(0, count - 1), viewerHasVoted: false };
      }
      return voteForProject(projectId);
    },
    onSuccess: (state) => {
      setCount(state.voteCount);
      setVoted(state.viewerHasVoted);
    },
  });

  const error =
    mutation.error instanceof ApiRequestError ?
      tErrors(mapApiError({ status: mutation.error.status, body: { error: mutation.error.code } }))
    : mutation.error ? tErrors("unknown")
    : null;

  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="project-vote-panel">
      <p className="m-0 text-sm font-medium text-foreground" data-testid="project-vote-count">
        {t("count", { count })}
      </p>
      {isOwner ?
        null
      : <Button
          type="button"
          size="sm"
          variant={voted ? "default" : "outline"}
          aria-pressed={voted}
          disabled={mutation.isPending}
          data-testid="project-vote-button"
          onClick={() => mutation.mutate()}
        >
          {voted ? t("withdraw") : t("cta")}
        </Button>
      }
      {error ?
        <p className="m-0 text-sm text-destructive" role="alert">
          {error}
        </p>
      : null}
    </div>
  );
}
