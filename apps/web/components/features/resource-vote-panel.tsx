"use client";

import type {
  CastResourceVoteBody,
  ResourceVoteReason,
  ResourceVotesResponse,
} from "@allaboard/types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@allaboard/ui/components/card";
import { Label } from "@allaboard/ui/components/label";
import { Textarea } from "@allaboard/ui/components/textarea";

import { MemberSigningPrompt } from "@/components/features/member-signing-prompt";
import { txExplorerUrl } from "@/lib/intuition-proof";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { MEMBER_SIGNING_QUERY_KEY } from "@/lib/member-signing-client";
import {
  castResourceVote,
  withdrawResourceVote,
} from "@/lib/resource-vote-client";

/** -1 reasons, in display order (resource-votes.md, decision 4). */
const RESOURCE_VOTE_REASONS: readonly ResourceVoteReason[] = [
  "outdated",
  "incorrect",
  "off_topic",
  "low_quality",
];

/** Same limit as the API (`RESOURCE_VOTE_COMMENT_MAX`). */
export const RESOURCE_VOTE_COMMENT_MAX = 280;

type Props = {
  resourceId: string;
  initial: ResourceVotesResponse;
};

/** Counts after the viewer withdraws their vote (the API answers 204). */
function withoutViewerVote(state: ResourceVotesResponse): ResourceVotesResponse {
  const vote = state.viewer.vote;
  if (!vote) return state;
  const downReasons = { ...state.downReasons };
  if (vote.value === -1 && vote.reason) {
    downReasons[vote.reason] = Math.max(0, downReasons[vote.reason] - 1);
  }
  return {
    up: vote.value === 1 ? Math.max(0, state.up - 1) : state.up,
    down: vote.value === -1 ? Math.max(0, state.down - 1) : state.down,
    downReasons,
    viewer: { canVote: state.viewer.canVote },
  };
}

export function ResourceVotePanel({ resourceId, initial }: Props) {
  const t = useTranslations("resources.votes");
  const tErrors = useTranslations("errors");
  const reasonId = useId();
  const commentId = useId();
  const [state, setState] = useState(initial);
  const [downOpen, setDownOpen] = useState(false);
  const [reason, setReason] = useState<ResourceVoteReason | "">("");
  const [comment, setComment] = useState("");
  const queryClient = useQueryClient();
  // A vote, a switch or a withdrawal queues a step for the member to sign (ADR 0011 §2b).
  const refreshSigning = () =>
    void queryClient.invalidateQueries({ queryKey: MEMBER_SIGNING_QUERY_KEY });

  const cast = useMutation({
    mutationFn: (body: CastResourceVoteBody) => castResourceVote(resourceId, body),
    onSuccess: (next) => {
      setState(next);
      setDownOpen(false);
      setReason("");
      setComment("");
      refreshSigning();
    },
  });
  const withdraw = useMutation({
    mutationFn: () => withdrawResourceVote(resourceId),
    onSuccess: () => {
      setState((current) => withoutViewerVote(current));
      refreshSigning();
    },
  });

  const pending = cast.isPending || withdraw.isPending;
  const error = cast.error ?? withdraw.error;
  const errorKey =
    error instanceof ApiRequestError ?
      mapApiError({ status: error.status, body: { error: error.code } })
    : error ? "unknown"
    : null;

  const { viewer } = state;
  const vote = viewer.vote;
  const reasons = RESOURCE_VOTE_REASONS.filter((key) => state.downReasons[key] > 0);
  const canSubmitDown =
    reason !== "" && comment.length <= RESOURCE_VOTE_COMMENT_MAX && !pending;
  const proofUrl = state.proof ? txExplorerUrl(state.proof.txHash) : null;
  const voteUrl =
    vote?.signature?.status === "confirmed" ? txExplorerUrl(vote.signature.txHash) : null;

  return (
    <Card className="mt-6" data-testid="resource-votes">
      <CardHeader>
        <CardTitle className="text-lg">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <p className="m-0 text-base font-medium" data-testid="resource-votes-up">
            {t("upCount", { count: state.up })}
          </p>
          <p className="m-0 text-base font-medium" data-testid="resource-votes-down">
            {t("downCount", { count: state.down })}
          </p>
        </div>
        {reasons.length > 0 ?
          <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm text-muted-foreground">
            {reasons.map((key) => (
              <li key={key}>
                {t(`reasons.${key}`)} · {state.downReasons[key]}
              </li>
            ))}
          </ul>
        : null}

        {viewer.blocker ?
          <p className="m-0 text-sm text-muted-foreground" data-testid="resource-votes-blocker">
            {t(`blocker.${viewer.blocker}`)}
          </p>
        : null}

        {viewer.canVote && vote ?
          <div className="flex flex-col gap-2" data-testid="resource-votes-own">
            <p className="m-0 text-sm">
              {vote.value === 1 ?
                t("ownUp")
              : t("ownDown", { reason: t(`reasons.${vote.reason ?? "low_quality"}`) })}
            </p>
            {vote.comment ?
              <p className="m-0 text-sm text-muted-foreground">« {vote.comment} »</p>
            : null}
            {voteUrl ?
              <a
                href={voteUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-primary underline-offset-4 hover:underline"
                data-testid="resource-vote-proof"
              >
                {t("voteOnChain")}
              </a>
            : null}
          </div>
        : null}

        {viewer.canVote ?
          // The viewer's votes and +1s still to confirm (ADR 0011 §3).
          <MemberSigningPrompt />
        : null}

        {viewer.canVote && !downOpen ?
          <div className="flex flex-wrap gap-2">
            {vote?.value !== 1 ?
              <Button
                type="button"
                size="sm"
                disabled={pending}
                data-testid="resource-vote-up"
                onClick={() => cast.mutate({ value: 1 })}
              >
                {vote ? t("switchUp") : t("up")}
              </Button>
            : null}
            {vote?.value !== -1 ?
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                data-testid="resource-vote-down"
                onClick={() => setDownOpen(true)}
              >
                {vote ? t("switchDown") : t("down")}
              </Button>
            : null}
            {vote ?
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                data-testid="resource-vote-withdraw"
                onClick={() => withdraw.mutate()}
              >
                {t("withdraw")}
              </Button>
            : null}
          </div>
        : null}

        {viewer.canVote && downOpen ?
          <form
            className="flex flex-col gap-3 rounded-lg border border-border p-4"
            data-testid="resource-vote-down-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (canSubmitDown) {
                cast.mutate({
                  value: -1,
                  reason,
                  comment: comment.trim() || undefined,
                });
              }
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={reasonId}>{t("reasonLabel")}</Label>
              <select
                id={reasonId}
                value={reason}
                onChange={(event) => setReason(event.target.value as ResourceVoteReason | "")}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                data-testid="resource-vote-reason"
              >
                <option value="">{t("reasonPlaceholder")}</option>
                {RESOURCE_VOTE_REASONS.map((key) => (
                  <option key={key} value={key}>
                    {t(`reasons.${key}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={commentId}>{t("commentLabel")}</Label>
              <Textarea
                id={commentId}
                value={comment}
                maxLength={RESOURCE_VOTE_COMMENT_MAX}
                placeholder={t("commentPlaceholder")}
                onChange={(event) => setComment(event.target.value)}
                data-testid="resource-vote-comment"
              />
              <p className="m-0 text-xs text-muted-foreground">
                {t("commentHint", { max: RESOURCE_VOTE_COMMENT_MAX })}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={!canSubmitDown}
                data-testid="resource-vote-down-submit"
              >
                {cast.isPending ? t("submitPending") : t("submitDown")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setDownOpen(false);
                  setReason("");
                  setComment("");
                }}
              >
                {t("cancel")}
              </Button>
            </div>
          </form>
        : null}

        {errorKey ?
          <p className="m-0 text-sm text-destructive" role="alert">
            {tErrors(errorKey)}
          </p>
        : null}

        {state.proof ?
          <p
            className="m-0 text-xs leading-relaxed text-muted-foreground"
            data-testid="resource-votes-proof"
          >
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
      </CardContent>
    </Card>
  );
}
