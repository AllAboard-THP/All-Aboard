import type { CertificationProof } from "@allaboard/types";

/** Block explorer of the network the publisher writes to (ADR 0009: testnet only). */
const EXPLORER_BY_NETWORK: Record<CertificationProof["network"], string> = {
  "intuition-testnet": "https://testnet.explorer.intuition.systems",
};

/** Explorer link to the transaction that created the +1, when known. */
export function certificationProofUrl(proof: CertificationProof): string | null {
  if (!proof.txHash || !/^0x[0-9a-f]{64}$/i.test(proof.txHash)) return null;
  return `${EXPLORER_BY_NETWORK[proof.network]}/tx/${proof.txHash}`;
}

/** Explorer page of a member account (ADR 0011): every deposit it made. */
export function accountExplorerUrl(address: string): string | null {
  if (!/^0x[0-9a-f]{40}$/i.test(address)) return null;
  return `${EXPLORER_BY_NETWORK["intuition-testnet"]}/address/${address}`;
}

/** Explorer link to a transaction (the profile link of a member account). */
export function txExplorerUrl(txHash: string | undefined): string | null {
  if (!txHash || !/^0x[0-9a-f]{64}$/i.test(txHash)) return null;
  return `${EXPLORER_BY_NETWORK["intuition-testnet"]}/tx/${txHash}`;
}

/** Which disclosure fits the published +1s of a profile (ADR 0011 §2). */
export type CertificationDisclosure = "proofDisclosure" | "proofDisclosureSigned" | "proofDisclosureMixed";

/**
 * `proofDisclosureSigned` when every published +1 was confirmed by its
 * attester's own account, `proofDisclosure` (All-Aboard on their behalf) when
 * none was, `proofDisclosureMixed` otherwise. Null when nothing is published.
 */
export function certificationDisclosure(
  proofs: readonly (CertificationProof | undefined)[],
): CertificationDisclosure | null {
  const published = proofs.filter((proof): proof is CertificationProof => Boolean(proof));
  if (published.length === 0) return null;
  const signed = published.filter((proof) => proof.signedByAttester).length;
  if (signed === 0) return "proofDisclosure";
  return signed === published.length ? "proofDisclosureSigned" : "proofDisclosureMixed";
}
