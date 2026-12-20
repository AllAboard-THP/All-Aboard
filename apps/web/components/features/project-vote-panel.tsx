"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { ProjectProof, ProjectVoteSignature } from "@allaboard/types";
import { Button } from "@allaboard/ui/components/button";

import { MemberSigningPrompt } from "@/components/features/member-signing-prompt";
import { Link } from "@/i18n/navigation";
import { txExplorerUrl } from "@/lib/intuition-proof";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { voteForProject, withdrawProjectVote } from "@/lib/project-client";

type Props = {
  projectId: string;
  initialCount: number;
  initialVoted: boolean;
  initialSignature?: ProjectVoteSignature;
  /** The project's terms on Intuition, once created. */
  proof?: ProjectProof;
  /** The owner sees the count, not the button. */
  isOwner: boolean;
  /** Logged out: a sign-in link replaces the button. */
  signedIn: boolean;
};

/**
 * +1 on a project (Docs/product/projects.md). With member signing on, the +1
 * is a deposit from the voter's own account (ADR 0011 §2c).
 */
export function ProjectVotePanel({
  projectId,
  initialCount,
  initialVoted,
  initialSignature,
  proof,
  isOwner,
  signedIn,
}: Props) {
  const t = useTranslations("projects.vote");
  const tErrors = useTranslations("errors");
  const [count, setCount] = useState(initialCount);
  const [voted, setVoted] = useState(initialVoted);
  const [signature, setSignature] = useState(initialSignature);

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
      setSignature("viewerVoteSignature" in state ? state.viewerVoteSignature : undefined);
    },
  });

  const error =
    mutation.error instanceof ApiRequestError ?
      tErrors(mapApiError({ status: mutation.error.status, body: { error: mutation.error.code } }))
    : mutation.error ? tErrors("unknown")
    : null;

  const voteUrl = signature?.status === "confirmed" ? txExplorerUrl(signature.txHash) : null;
  const proofUrl = proof ? txExplorerUrl(proof.txHash) : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3" data-testid="project-vote-panel">
        <p className="m-0 text-sm font-medium text-foreground" data-testid="project-vote-count">
          {t("count", { count })}
        </p>
        {isOwner ?
          null
        : !signedIn ?
          <Link
            href={`/login?returnTo=${encodeURIComponent(`/projects/${projectId}`)}`}
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            data-testid="project-vote-sign-in"
          >
            {t("signInToVote")}
          </Link>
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
        {voteUrl ?
          <a
            href={voteUrl}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-primary underline-offset-4 hover:underline"
            data-testid="project-vote-proof"
          >
            {t("voteOnChain")}
          </a>
        : null}
        {error ?
          <p className="m-0 text-sm text-destructive" role="alert">
            {error}
          </p>
        : null}
      </div>
      {voted && !isOwner ?
        // The viewer's +1s still to confirm on Intuition (ADR 0011 §3).
        <MemberSigningPrompt />
      : null}
      {proof ?
        <p className="m-0 text-xs leading-relaxed text-muted-foreground" data-testid="project-votes-proof">
          {t("proofNote")}{" "}
          {proofUrl ?
            <a
              href={proofUrl}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline-offset-4 hover:underline"
            >
              {t("proofLink")}
            </a>
          : null}
        </p>
      : null}
    </div>
  );
}
