import { calculateAtomId, calculateTripleId } from "@0xintuition/ids";
import type { IntuitionChain, TripleSpec } from "../intuition/chain.js";

/** In-memory MultiVault: deterministic ids, triples need existing terms. */
export function fakeIntuitionChain() {
  const terms = new Set<string>();
  const calls: { atoms: string[][]; triples: TripleSpec[][] } = {
    atoms: [],
    triples: [],
  };
  let failNext: string | null = null;
  let tx = 0;
  const chain: IntuitionChain = {
    operatorAddress: "0x0000000000000000000000000000000000000001",
    multiVaultAddress: "0x0000000000000000000000000000000000000002",
    async isTermCreated(id) {
      return terms.has(id);
    },
    async createAtoms(data) {
      if (failNext) {
        const message = failNext;
        failNext = null;
        throw new Error(message);
      }
      calls.atoms.push(data);
      for (const item of data) terms.add(calculateAtomId(item));
      tx += 1;
      return { hash: `0x${tx.toString(16).padStart(64, "0")}`, blockNumber: BigInt(tx) };
    },
    async createTriples(triples) {
      calls.triples.push(triples);
      for (const t of triples) {
        for (const id of [t.subjectId, t.predicateId, t.objectId]) {
          if (!terms.has(id)) throw new Error("MultiVault_TermDoesNotExist");
        }
        terms.add(calculateTripleId(t.subjectId, t.predicateId, t.objectId));
      }
      tx += 1;
      return { hash: `0x${tx.toString(16).padStart(64, "0")}`, blockNumber: BigInt(tx) };
    },
    async balance() {
      return "10";
    },
    async balanceOf() {
      return 0n;
    },
    async transfer() {
      throw new Error("not used");
    },
  };
  return {
    chain,
    calls,
    terms,
    failOnce(message: string) {
      failNext = message;
    },
  };
}
