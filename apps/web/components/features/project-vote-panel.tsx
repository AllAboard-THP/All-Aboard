"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import type {
  ProjectContributor,
  ProjectProof,
  ProjectSkillVouch,
  ProjectVoteResponse,
  ProjectVoteSignature,
  Skill,
} from "@allaboard/types";
import { Button } from "@allaboard/ui/components/button";
import { PlusOnes } from "@allaboard/ui/components/plus-ones";
import { Recognition } from "@allaboard/ui/components/recognition";

import { MemberSigningPrompt } from "@/components/features/member-signing-prompt";
import { Link } from "@/i18n/navigation";
import { txExplorerUrl } from "@/lib/intuition-proof";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";
import { MEMBER_SIGNING_QUERY_KEY } from "@/lib/member-signing-client";
import { voteForProject, withdrawProjectVote } from "@/lib/project-client";

type Props = {
  projectId: string;
  /** Skills of the project, which a voter can vouch for (slice 7). */
  skills: Skill[];
  initialCount: number;
  initialVoted: boolean;
  initialSignature?: ProjectVoteSignature;
  initialVouches: ProjectSkillVouch[];
  initialViewerSkillIds: string[];
  /** The project's terms on Intuition, once created. */
  proof?: ProjectProof;
  /** The owner sees the counts, not the controls. */
  isOwner: boolean;
  /** A co-contributor neither (slice 9), but may still have a withdrawal to confirm. */
  isContributor?: boolean;
  /** Logged out: a sign-in link replaces the controls. */
  signedIn: boolean;
  /** The owner, then the co-contributors: a +1 supports them all (slice 10). */
  team?: ProjectContributor[];
  /** Who joined after the viewer's +1, which does not include them. */
  initialMissingIds?: string[];
};

type Action =
  | { kind: "vote"; skillIds: string[] }
  | { kind: "skills"; skillIds: string[] }
  | { kind: "include" }
  | { kind: "withdraw" };

/**
 * +1 on a project (Docs/product/projects.md). The voter can tick the skills
 * they vouch for (slice 7). With member signing on, the +1 is a deposit from
 * the voter's own account (ADR 0011 §2c); the skills stay in Postgres.
 */
export function ProjectVotePanel({
  projectId,
  skills,
  initialCount,
  initialVoted,
  initialSignature,
  initialVouches,
  initialViewerSkillIds,
  proof,
  isOwner,
  isContributor = false,
  signedIn,
  team = [],
  initialMissingIds = [],
}: Props) {
  const onTeam = isOwner || isContributor;
  const t = useTranslations("projects.vote");
  const locale = useLocale();
  const tErrors = useTranslations("errors");
  const queryClient = useQueryClient();
  const [count, setCount] = useState(initialCount);
  const [voted, setVoted] = useState(initialVoted);
  const [signature, setSignature] = useState(initialSignature);
  const [vouches, setVouches] = useState(initialVouches);
  /** Ticked skills: the viewer's vouches once voted, a draft before. */
  const [ticked, setTicked] = useState<string[]>(initialViewerSkillIds);
  const [missingIds, setMissingIds] = useState(initialMissingIds);

  function apply(state: ProjectVoteResponse) {
    setCount(state.voteCount);
    setVoted(state.viewerHasVoted);
    setSignature(state.viewerVoteSignature);
    setVouches(state.skillVouches);
    setTicked(state.viewerVouchedSkillIds);
    setMissingIds(state.viewerVoteMissingIds ?? []);
  }

  const mutation = useMutation({
    mutationFn: async (action: Action): Promise<ProjectVoteResponse | null> => {
      if (action.kind === "withdraw") {
        await withdrawProjectVote(projectId);
        return null;
      }
      return voteForProject(
        projectId,
        action.kind === "include" ? { includeTeam: true } : { skillIds: action.skillIds },
      );
    },
    onSuccess: (state) => {
      // A +1 queues a deposit to sign, a withdrawal a redeem (ADR 0011 §2c).
      void queryClient.invalidateQueries({ queryKey: MEMBER_SIGNING_QUERY_KEY });
      if (state) return apply(state);
      // Withdrawn: the +1 and its skills go.
      setCount((value) => Math.max(0, value - 1));
      setVoted(false);
      setSignature(undefined);
      setVouches((list) =>
        list
          .map((vouch) =>
            ticked.includes(vouch.skillId) ? { ...vouch, count: vouch.count - 1 } : vouch,
          )
          .filter((vouch) => vouch.count > 0),
      );
      setTicked([]);
      setMissingIds([]);
    },
  });

  function toggle(skillId: string) {
    const next =
      ticked.includes(skillId) ? ticked.filter((id) => id !== skillId) : [...ticked, skillId];
    setTicked(next);
    // Once voted, a change is saved at once; before, it waits for the +1.
    if (voted) mutation.mutate({ kind: "skills", skillIds: next });
  }

  const error =
    mutation.error instanceof ApiRequestError ?
      tErrors(mapApiError({ status: mutation.error.status, body: { error: mutation.error.code } }))
    : mutation.error ? tErrors("unknown")
    : null;

  const voteUrl = signature?.status === "confirmed" ? txExplorerUrl(signature.txHash) : null;
  const proofUrl = proof ? txExplorerUrl(proof.txHash) : null;
  const countFor = (skillId: string) =>
    vouches.find((vouch) => vouch.skillId === skillId)?.count ?? 0;
  const vouched = skills.filter((skill) => countFor(skill.id) > 0);
  const canPick = signedIn && !onTeam && skills.length > 0;
  const names = (people: ProjectContributor[]) =>
    new Intl.ListFormat(locale, { type: "conjunction" }).format(
      people.map((person) => person.displayName),
    );
  /** Each person's own claim, the owner's included, once a co-contributor has one (slice 11). */
  const teamProofs = team.flatMap((person, index) => {
    const url = txExplorerUrl((index === 0 ? proof : person.proof)?.txHash);
    return url ? [{ id: person.id, name: person.displayName, url }] : [];
  });
  const showTeamProofs = team.slice(1).some((person) => person.proof);
  const missing = voted ? team.filter((person) => missingIds.includes(person.id)) : [];

  return (
    <Recognition
      figure={<PlusOnes figure data-testid="project-vote-count" text={t("count", { count })} />}
    >
      <div className="flex max-w-[34rem] flex-col gap-4">
        <h2 className="text-heading m-0 text-foreground">{t("backers", { count })}</h2>
        <div
          className="flex flex-wrap items-center gap-x-5 gap-y-3 empty:hidden"
          data-testid="project-vote-panel"
        >
          {onTeam ?
            null
          : !signedIn ?
            <Link
              href={`/login?returnTo=${encodeURIComponent(`/projects/${projectId}`)}`}
              className="link text-sm"
              data-testid="project-vote-sign-in"
            >
              {t("signInToVote")}
            </Link>
          : <Button
              type="button"
              size="sm"
              variant={voted ? "quiet" : "default"}
              className={voted ? "not-first:ml-0" : undefined}
              aria-pressed={voted}
              disabled={mutation.isPending}
              data-testid="project-vote-button"
              onClick={() =>
                mutation.mutate(voted ? { kind: "withdraw" } : { kind: "vote", skillIds: ticked })
              }
            >
              {voted ? t("withdraw") : t("cta")}
            </Button>
          }
          {voteUrl ?
            <a
              href={voteUrl}
              target="_blank"
              rel="noreferrer"
              className="link text-sm"
              data-testid="project-vote-proof"
            >
              {t("voteOnChain")}
            </a>
          : null}
        </div>

        {signedIn && !onTeam && team.length > 1 && missing.length === 0 ?
          <p className="m-0 text-sm leading-relaxed text-copy" data-testid="project-vote-team">
            {t("wholeTeam", { names: names(team) })}
          </p>
        : null}
        {missing.length > 0 ?
          // A +1 never extends by itself to someone who joins later: the voter decides.
          <div className="flex flex-col items-start gap-2" data-testid="project-vote-missing">
            <p className="m-0 text-sm leading-relaxed text-copy">
              {t("missing", { names: names(missing), count: missing.length })}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={mutation.isPending}
              data-testid="project-vote-include"
              onClick={() => mutation.mutate({ kind: "include" })}
            >
              {t("include", { name: missing[0]!.displayName, count: missing.length })}
            </Button>
          </div>
        : null}

        {vouched.length > 0 && !canPick ?
          <ul
            className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm text-muted-foreground"
            data-testid="project-skill-vouches"
          >
            {vouched.map((skill) => (
              <li key={skill.id}>
                {skill.label} <span className="font-[600] text-honey">+{countFor(skill.id)}</span>
              </li>
            ))}
          </ul>
        : null}

        {canPick ?
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0" data-testid="project-vote-skills">
            <legend className="mb-2 text-sm text-muted-foreground">
              {voted ? t("skillsVoted") : t("skillsBefore")}
            </legend>
            <div className="flex flex-wrap gap-2">
              {skills.map((skill) => {
                const selected = ticked.includes(skill.id);
                return (
                  <Button
                    key={skill.id}
                    type="button"
                    size="sm"
                    variant="choice"
                    className="border-border"
                    aria-pressed={selected}
                    disabled={mutation.isPending}
                    onClick={() => toggle(skill.id)}
                  >
                    {skill.label}
                    {countFor(skill.id) > 0 ?
                      <span className="font-[600] text-honey tabular-nums">+{countFor(skill.id)}</span>
                    : null}
                  </Button>
                );
              })}
            </div>
          </fieldset>
        : null}

        {error ?
          <p className="m-0 text-sm text-destructive" role="alert">
            {error}
          </p>
        : null}
        {signedIn && !isOwner ?
          // The viewer's +1s and withdrawals still to confirm (ADR 0011 §3):
          // it must stay after a withdrawal, whose redeem is signed too.
          <MemberSigningPrompt />
        : null}
        {proof ?
          <p className="m-0 text-meta leading-relaxed text-muted-foreground" data-testid="project-votes-proof">
            {t(showTeamProofs ? "proofNoteTeam" : "proofNote")}{" "}
            {showTeamProofs ?
              <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1" data-testid="project-team-proofs">
                {teamProofs.map((one) => (
                  <a
                    key={one.id}
                    href={one.url}
                    target="_blank"
                    rel="noreferrer"
                    className="link"
                    aria-label={t("proofOf", { name: one.name })}
                  >
                    {one.name} ↗
                  </a>
                ))}
              </span>
            : proofUrl ?
              <a
                href={proofUrl}
                target="_blank"
                rel="noreferrer"
                className="link"
              >
                {t("proofLink")}
              </a>
            : null}
          </p>
        : null}
      </div>
    </Recognition>
  );
}
