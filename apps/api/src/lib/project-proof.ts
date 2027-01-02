import type { ProjectProof } from "@allaboard/types";

const BYTES32 = /^0x[0-9a-f]{64}$/i;

/** The claim of an owner (`projects`) or a co-contributor (`project_contributors`), once on Intuition. */
export function projectProof(row: {
  claimTripleId: string | null;
  termsTxHash: string | null;
  termsPublishedAt: Date | null;
}): ProjectProof | undefined {
  if (!row.termsPublishedAt || !row.claimTripleId || !BYTES32.test(row.claimTripleId)) {
    return undefined;
  }
  return {
    network: "intuition-testnet",
    claimTripleId: row.claimTripleId,
    ...(row.termsTxHash ? { txHash: row.termsTxHash } : {}),
    publishedAt: row.termsPublishedAt.toISOString(),
  };
}
