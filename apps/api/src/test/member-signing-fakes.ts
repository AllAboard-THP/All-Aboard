/**
 * Test doubles of the member signing flow: a P-256 passkey simulated in Node
 * (real WebAuthn assertion format) and an in-memory chain and Alto.
 */
import { createHash, generateKeyPairSync, randomUUID, sign, type KeyObject } from "node:crypto";
import {
  counterTripleId,
  decodeKernelExecute,
  decodeMultiVaultCall,
  memberUserOperationHash,
} from "@allaboard/blockchain";
import type { MemberSigningAssertion } from "@allaboard/types";
import { isoCBOR } from "@simplewebauthn/server/helpers";
import { decodeFunctionData, parseAbi, parseEther, slice, toHex, type Hex } from "viem";
import type { UserOperation } from "viem/account-abstraction";
import type { MemberSigningChain } from "../intuition/member-accounts/signing.js";

export const ORIGIN = "http://localhost:3000";
export const RP_ID = "localhost";
export const PROFILE_ORIGIN = "https://dev.allaboard.fr";
export const CHAIN_ID = 13579;

/** A P-256 passkey simulated in Node: signs assertions the way a browser does. */
export function simulatedPasskey() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const cose = isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, new Uint8Array(Buffer.from(jwk.x!, "base64url"))],
      [-3, new Uint8Array(Buffer.from(jwk.y!, "base64url"))],
    ]),
  );
  const credentialId = Buffer.from(randomUUID().replaceAll("-", ""), "hex").toString("base64url");
  return { cose, credentialId, privateKey };
}

export function assertionFor(
  passkey: { credentialId: string; privateKey: KeyObject },
  challenge: string,
): MemberSigningAssertion {
  const rpIdHash = createHash("sha256").update(RP_ID).digest();
  // UP + UV, counter 0 (synced passkeys report 0).
  const authenticatorData = Buffer.concat([rpIdHash, Buffer.from([0x05]), Buffer.alloc(4)]);
  const clientDataJSON = Buffer.from(
    JSON.stringify({ type: "webauthn.get", challenge, origin: ORIGIN, crossOrigin: false }),
  );
  const signature = sign(
    "sha256",
    Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJSON).digest()]),
    passkey.privateKey,
  );
  return {
    id: passkey.credentialId,
    rawId: passkey.credentialId,
    type: "public-key",
    response: {
      authenticatorData: authenticatorData.toString("base64url"),
      clientDataJSON: clientDataJSON.toString("base64url"),
      signature: signature.toString("base64url"),
    },
    clientExtensionResults: {},
  };
}

/** In-memory chain and Alto: terms, shares, balances, permissions, operations sent. */
export function fakeInfra() {
  const terms = new Set<string>();
  const shares = new Map<string, bigint>();
  const deployed = new Set<string>();
  /** Installed session-key permissions, `account:permissionId`. */
  const permissions = new Set<string>();
  const kernelNonces = new Map<string, number>();
  const sent: UserOperation<"0.7">[] = [];
  const receipts = new Map<string, boolean>();
  const state = { balance: parseEther("0.2"), rejectNext: false, sessionCap: parseEther("0.01") };
  const chain: MemberSigningChain = {
    // Like `EntryPoint.getNonce`: the key in the high 192 bits.
    getNonce: async (_sender, key) => (key << 64n) | BigInt(sent.length),
    isDeployed: async (address) => deployed.has(address),
    isTermCreated: async (termId) => terms.has(termId.toLowerCase()),
    getShares: async (account, termId) => shares.get(`${account}:${termId.toLowerCase()}`) ?? 0n,
    balanceOf: async () => state.balance,
    kernelNonce: async (account) => kernelNonces.get(account) ?? 1,
    isPermissionInstalled: async (account, permissionId) =>
      permissions.has(`${account}:${permissionId.toLowerCase()}`),
  };

  /** Nonce key of a permission operation: `mode ‖ 0x02 ‖ permissionId…`. */
  function permissionOf(op: UserOperation<"0.7">) {
    const key = toHex(op.nonce >> 64n, { size: 24 });
    if (slice(key, 1, 2) !== "0x02") return null;
    return { enable: slice(key, 0, 1) === "0x01", permissionId: slice(key, 2, 6) };
  }

  const bundler = {
    estimateUserOperationGas: async () => ({
      preVerificationGas: 60_000n,
      verificationGasLimit: 300_000n,
      callGasLimit: 200_000n,
    }),
    getUserOperationGasPrice: async () => ({
      maxFeePerGas: 120_000_000n,
      maxPriorityFeePerGas: 600_000n,
    }),
    async sendUserOperation(userOperation: UserOperation<"0.7">) {
      if (state.rejectNext) {
        state.rejectNext = false;
        throw new Error("AA23 reverted");
      }
      const permission = permissionOf(userOperation);
      if (permission) {
        // What the account's policies enforce on-chain (spike #205, session keys).
        const installed = permissions.has(`${userOperation.sender}:${permission.permissionId}`);
        if (!permission.enable && !installed) throw new Error("AA23 reverted: permission not installed");
        for (const call of decodeKernelExecute(userOperation.callData)) {
          const decoded = decodeMultiVaultCall(call.data!);
          if (decoded.receiver !== userOperation.sender || (call.value ?? 0n) > state.sessionCap) {
            throw new Error("AA23 reverted: call policy");
          }
        }
      }
      sent.push(userOperation);
      return memberUserOperationHash(userOperation, CHAIN_ID);
    },
    async getUserOperationReceipt(hash: Hex) {
      if (!receipts.has(hash)) return null;
      return {
        success: receipts.get(hash)!,
        transactionHash: `0x${"ab".repeat(32)}` as Hex,
        actualGasUsed: 400_000n,
        actualGasCost: 40_000_000_000_000n,
      };
    },
  };

  const uninstallAbi = parseAbi([
    "function uninstallValidation(bytes21 vId, bytes deinitData, bytes hookDeinitData) payable",
  ]);

  /** Triples whose counter vault was seen: `counter → triple`. */
  const tripleOfCounter = new Map<string, string>();
  /** The other side of a triple's vaults, as the MultiVault pairs them. */
  function oppositeOf(termId: string): string {
    const term = termId.toLowerCase();
    const triple = tripleOfCounter.get(term);
    if (triple) return triple;
    const counter = counterTripleId(term as Hex).toLowerCase();
    tripleOfCounter.set(counter, term);
    return counter;
  }

  /**
   * Mines every sent operation: deposits create shares, redeems remove them,
   * permissions install. Like the MultiVault, a deposit reverts while the
   * account holds shares on the other side (`MultiVault_HasCounterStake`); a
   * reverted operation changes no position.
   */
  function mine(success = true) {
    for (const op of sent) {
      const hash = memberUserOperationHash(op, CHAIN_ID);
      if (receipts.has(hash)) continue;
      deployed.add(op.sender);
      const permission = permissionOf(op);
      if (permission?.enable) permissions.add(`${op.sender}:${permission.permissionId}`);
      if (!success) {
        receipts.set(hash, false);
        continue;
      }
      const next = new Map(shares);
      const uninstalled: string[] = [];
      let ok = true;
      for (const call of decodeKernelExecute(op.callData)) {
        if (call.to === op.sender) {
          const { args } = decodeFunctionData({ abi: uninstallAbi, data: call.data! });
          uninstalled.push(`${op.sender}:${slice(args[0], 1, 5)}`);
          continue;
        }
        const decoded = decodeMultiVaultCall(call.data!);
        const term = decoded.termId.toLowerCase();
        const key = `${op.sender}:${term}`;
        if (decoded.functionName === "deposit") {
          if ((next.get(`${op.sender}:${oppositeOf(term)}`) ?? 0n) > 0n) {
            ok = false;
            break;
          }
          next.set(key, (next.get(key) ?? 0n) + (call.value ?? 0n) - 1n);
        } else {
          oppositeOf(term);
          next.set(key, 0n);
        }
      }
      receipts.set(hash, ok);
      if (!ok) continue;
      for (const [key, value] of next) shares.set(key, value);
      for (const key of uninstalled) permissions.delete(key);
    }
  }
  return { chain, bundler, terms, shares, permissions, kernelNonces, sent, receipts, state, mine };
}
