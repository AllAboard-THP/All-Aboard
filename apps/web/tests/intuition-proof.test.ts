import type { CertificationProof } from "@allaboard/types";
import { describe, expect, it } from "vitest";

import { certificationDisclosure } from "@/lib/intuition-proof";

const proof = (signed: boolean): CertificationProof => ({
  network: "intuition-testnet",
  attestationTripleId: `0x${"aa".repeat(32)}`,
  claimTripleId: `0x${"bb".repeat(32)}`,
  publishedAt: "2026-12-08T09:00:00.000Z",
  ...(signed ? { signedByAttester: { account: "0x313E315DBc729a264Ca10231C39113e2dFe200BD" } } : {}),
});

describe("certificationDisclosure", () => {
  it("says nothing while no +1 is published", () => {
    expect(certificationDisclosure([undefined, undefined])).toBeNull();
  });

  it("says All-Aboard recorded them when no attester signed", () => {
    expect(certificationDisclosure([proof(false), undefined])).toBe("proofDisclosure");
  });

  it("says each person confirmed them when every attester signed", () => {
    expect(certificationDisclosure([proof(true), proof(true), undefined])).toBe("proofDisclosureSigned");
  });

  it("says both when some were signed by their attester", () => {
    expect(certificationDisclosure([proof(true), proof(false)])).toBe("proofDisclosureMixed");
  });
});
