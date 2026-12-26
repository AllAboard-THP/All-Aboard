/**
 * A member's project +1 on-chain (ADR 0011 §2c): the voter's own account holds
 * it as a deposit in the vault of `(owner) contributedTo (project)`.
 */
import { projectTerms } from "@allaboard/blockchain";
import type { AppDatabase } from "../db/client.js";
import { projectVotesOnChainEnabled } from "./config.js";
import {
  memberAttestationConfig,
  reconcileMemberPosition,
} from "./member-accounts/attestations.js";

/**
 * With member signing on, a +1 queues a deposit and a withdrawal a redeem (or
 * cancels the deposit if it was never signed). Off (member signing off, or
 * `INTUITION_PROJECT_VOTES_ENABLED=false`): the +1 stays in Postgres only.
 */
export async function syncProjectVotePosition(
  tx: Pick<AppDatabase, "select" | "insert" | "update">,
  input: {
    voteId: string;
    voterId: string;
    project: { id: string; ownerId: string };
    voted: boolean;
  },
): Promise<void> {
  if (!projectVotesOnChainEnabled()) return;
  const signing = memberAttestationConfig();
  if (!signing) return;
  const terms = projectTerms({
    profileOrigin: signing.profileOrigin,
    projectId: input.project.id,
    ownerId: input.project.ownerId,
  });
  await reconcileMemberPosition(tx, {
    userId: input.voterId,
    sourceType: "project_vote",
    sourceId: input.voteId,
    termId: input.voted ? terms.claim.id : null,
    assetsWei: signing.depositWei,
  });
}
