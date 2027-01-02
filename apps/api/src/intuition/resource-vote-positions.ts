/**
 * A member's resource vote on-chain (ADR 0011 §2b, #216): the voter's own
 * account holds it as a deposit on the resource's terms.
 */
import { resourceTerms } from "@allaboard/blockchain";
import type { AppDatabase } from "../db/client.js";
import type { resources } from "../db/schema.js";
import { resourceVotesOnChainEnabled } from "./config.js";
import {
  memberAttestationConfig,
  reconcileMemberPosition,
} from "./member-accounts/attestations.js";

type ResourceRow = typeof resources.$inferSelect;

/**
 * With member signing on, the voter's account holds the vote on-chain
 * (ADR 0011 §2b): a deposit in the vault of `(resource) hasTag (useful)` for a
 * +1, in its counter vault for a -1, nothing once withdrawn. Off (member
 * signing off, or `INTUITION_RESOURCE_VOTES_ENABLED` unset): the vote stays in
 * Postgres only.
 */
export async function syncVotePosition(
  tx: Pick<AppDatabase, "select" | "insert" | "update">,
  input: {
    voteId: string;
    voterId: string;
    resource: Pick<ResourceRow, "id" | "userId">;
    value: number | null;
  },
): Promise<void> {
  if (!resourceVotesOnChainEnabled()) return;
  const signing = memberAttestationConfig();
  if (!signing) return;
  const terms = resourceTerms({
    profileOrigin: signing.profileOrigin,
    resourceId: input.resource.id,
    authorId: input.resource.userId,
  });
  await reconcileMemberPosition(tx, {
    userId: input.voterId,
    sourceType: "resource_vote",
    sourceId: input.voteId,
    termId:
      input.value === 1 ? terms.claim.id
      : input.value === -1 ? terms.againstId
      : null,
    assetsWei: signing.depositWei,
  });
}
