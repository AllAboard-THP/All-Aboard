import { calculateAtomId } from "@0xintuition/ids";
import { linkedAccountId } from "@0xintuition/predicates/linkedAccount";
import { concat, decodeAbiParameters, getAddress, recoverAddress, size, slice, type Address } from "viem";
import { describe, expect, it } from "vitest";
import { PHONE_TEST } from "./account.fixtures";
import {
  accountAtom,
  assertionMatchesUserOp,
  authenticatorIdHash,
  base64UrlToBytes,
  bytesToBase64Url,
  decodeKernelExecute,
  decodeMultiVaultCall,
  encodeKernelExecute,
  encodePasskeySignature,
  encodeVerifyingPaymasterData,
  stubVerifyingPaymasterData,
  verifyingPaymasterDigest,
  verifyingPaymasterHash,
  KERNEL_V3_3,
  LINKED_ACCOUNT_PREDICATE,
  linkedAccountTriple,
  memberAccountAddress,
  memberAccountFactory,
  memberUserOperationHash,
  multiVaultDepositCall,
  multiVaultRedeemCall,
  parseP256DerSignature,
  ROOT_PASSKEY_NONCE_KEY,
  stubPasskeySignature,
  webAuthnChallenge,
  type PasskeyPublicKey,
} from "./account";
import { personAtom, type Hex } from "./index";

const KEY: PasskeyPublicKey = {
  credentialId: PHONE_TEST.passkey.credentialId,
  x: BigInt(PHONE_TEST.passkey.x),
  y: BigInt(PHONE_TEST.passkey.y),
};
const ACCOUNT = PHONE_TEST.ops.deposit.sender as Address;
const P256_N = BigInt(
  "0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551",
);

/** DER-encodes `r`, `s` the way authenticators do (leading 0x00 when the high bit is set). */
function der(r: bigint, s: bigint): Hex {
  const int = (value: bigint) => {
    let body = value.toString(16);
    if (body.length % 2) body = `0${body}`;
    if (Number.parseInt(body.slice(0, 2), 16) >= 0x80) body = `00${body}`;
    return `02${(body.length / 2).toString(16).padStart(2, "0")}${body}`;
  };
  const seq = int(r) + int(s);
  return `0x30${(seq.length / 2).toString(16).padStart(2, "0")}${seq}`;
}

function userOperation(name: "deposit" | "redeem") {
  const op = PHONE_TEST.ops[name];
  const deploys = op.initCode !== "0x";
  return {
    sender: op.sender as Address,
    nonce: BigInt(op.nonce),
    ...(deploys ?
      {
        factory: op.initCode.slice(0, 42) as Address,
        factoryData: `0x${op.initCode.slice(42)}` as Hex,
      }
    : {}),
    callData: op.callData as Hex,
    callGasLimit: BigInt(op.callGasLimit),
    verificationGasLimit: BigInt(op.verificationGasLimit),
    preVerificationGas: BigInt(op.preVerificationGas),
    maxFeePerGas: BigInt(op.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(op.maxPriorityFeePerGas),
    paymaster: op.paymaster as Address,
    paymasterVerificationGasLimit: BigInt(op.paymasterVerificationGasLimit),
    paymasterPostOpGasLimit: BigInt(op.paymasterPostOpGasLimit),
    paymasterData: op.paymasterData as Hex,
    signature: op.signature as Hex,
  };
}

describe("member account (golden: spike #205 phone test, on testnet)", () => {
  it("computes the deployed account address from the passkey", () => {
    expect(memberAccountAddress(KEY)).toBe(ACCOUNT);
  });

  it("builds the factory call of the first operation", () => {
    const { factory, factoryData } = memberAccountFactory(KEY);
    expect(concat([factory, factoryData]).toLowerCase()).toBe(
      PHONE_TEST.ops.deposit.initCode.toLowerCase(),
    );
    expect(factory).toBe(KERNEL_V3_3.factory);
  });

  it("another index gives another account", () => {
    expect(memberAccountAddress(KEY, 1n)).not.toBe(ACCOUNT);
  });

  it("uses the root passkey nonce key", () => {
    for (const name of ["deposit", "redeem"] as const) {
      expect(BigInt(PHONE_TEST.ops[name].nonce) >> 64n).toBe(ROOT_PASSKEY_NONCE_KEY);
    }
  });

  it("encodes the sponsored deposit and redeem calls", () => {
    const position = {
      multiVault: PHONE_TEST.ops.deposit.target as Address,
      receiver: ACCOUNT,
      termId: PHONE_TEST.ops.deposit.args[1] as Hex,
    };
    expect(
      encodeKernelExecute([
        multiVaultDepositCall(position, BigInt(PHONE_TEST.ops.deposit.value)),
      ]),
    ).toBe(PHONE_TEST.ops.deposit.callData);
    expect(
      encodeKernelExecute([
        multiVaultRedeemCall(position, BigInt(PHONE_TEST.ops.redeem.args[3])),
      ]),
    ).toBe(PHONE_TEST.ops.redeem.callData);
  });

  it("hashes the user operations as the EntryPoint did", () => {
    for (const name of ["deposit", "redeem"] as const) {
      expect(memberUserOperationHash(userOperation(name), PHONE_TEST.chainId)).toBe(
        PHONE_TEST.ops[name].userOpHash,
      );
    }
  });

  it("the phone signed the hash as WebAuthn challenge", () => {
    const { deposit, redeem } = PHONE_TEST.ops;
    for (const op of [deposit, redeem]) {
      expect(JSON.parse(op.clientDataJSON).challenge).toBe(
        webAuthnChallenge(op.userOpHash as Hex),
      );
      expect(assertionMatchesUserOp(op.clientDataJSON, op.userOpHash as Hex)).toBe(true);
    }
    // An assertion for one operation does not sign another.
    expect(
      assertionMatchesUserOp(deposit.clientDataJSON, redeem.userOpHash as Hex),
    ).toBe(false);
  });

  it("encodes the passkey signature byte for byte", () => {
    for (const name of ["deposit", "redeem"] as const) {
      const op = PHONE_TEST.ops[name];
      const signature = encodePasskeySignature({
        authenticatorData: op.authenticatorData as Hex,
        clientDataJSON: op.clientDataJSON,
        signature: der(BigInt(op.r), BigInt(op.s)),
      });
      expect(signature).toBe(op.signature);
    }
  });

  it("normalises a high-s signature to low s", () => {
    const op = PHONE_TEST.ops.deposit;
    const r = BigInt(op.r);
    const s = BigInt(op.s);
    expect(parseP256DerSignature(der(r, P256_N - s))).toEqual({ r, s });
    expect(
      encodePasskeySignature({
        authenticatorData: op.authenticatorData as Hex,
        clientDataJSON: op.clientDataJSON,
        signature: der(r, P256_N - s),
      }),
    ).toBe(op.signature);
  });
});

describe("WebAuthn helpers", () => {
  it("rejects malformed DER and non-assertion client data", () => {
    expect(() => parseP256DerSignature("0x3006020101020101ff")).toThrow();
    expect(() => parseP256DerSignature("0x1234")).toThrow();
    expect(() =>
      encodePasskeySignature({
        authenticatorData: "0x00",
        clientDataJSON: '{"type":"webauthn.create"}',
        signature: der(1n, 1n),
      }),
    ).toThrow();
    expect(assertionMatchesUserOp("not json", PHONE_TEST.ops.deposit.userOpHash as Hex)).toBe(false);
  });

  it("round-trips base64url and hashes the raw credential id", () => {
    const bytes = base64UrlToBytes(KEY.credentialId);
    expect(bytes.length).toBe(32);
    expect(bytesToBase64Url(bytes)).toBe(KEY.credentialId);
    expect(() => base64UrlToBytes("a+b/")).toThrow();
    expect(authenticatorIdHash(KEY.credentialId)).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("refuses an empty batch and encodes a batch with mode 0x01", () => {
    expect(() => encodeKernelExecute([])).toThrow();
    const call = { to: ACCOUNT, value: 1n, data: "0x" as Hex };
    const batch = encodeKernelExecute([call, call]);
    // Selector (4 bytes), then the mode word: call type 0x01 = batch.
    expect(batch.slice(10, 12)).toBe("01");
  });
});

describe("decoding operations (paymaster policy)", () => {
  const position = {
    multiVault: getAddress(PHONE_TEST.ops.deposit.target),
    receiver: getAddress(ACCOUNT),
    termId: PHONE_TEST.ops.deposit.args[1] as Hex,
  };

  it("decodes the phone test deposit and redeem back to their calls", () => {
    const [deposit] = decodeKernelExecute(PHONE_TEST.ops.deposit.callData as Hex);
    expect(deposit!.to).toBe(position.multiVault);
    expect(deposit!.value).toBe(BigInt(PHONE_TEST.ops.deposit.value));
    expect(decodeMultiVaultCall(deposit!.data!)).toEqual({
      functionName: "deposit",
      receiver: position.receiver,
      termId: position.termId,
      curveId: 1n,
      minShares: 0n,
    });
    const [redeem] = decodeKernelExecute(PHONE_TEST.ops.redeem.callData as Hex);
    expect(decodeMultiVaultCall(redeem!.data!)).toMatchObject({
      functionName: "redeem",
      shares: BigInt(PHONE_TEST.ops.redeem.args[3]),
    });
  });

  it("round-trips a batch", () => {
    const calls = [
      multiVaultDepositCall(position, 5n),
      multiVaultRedeemCall(position, 7n),
    ];
    expect(decodeKernelExecute(encodeKernelExecute(calls))).toEqual(
      calls.map((call) => ({ value: 0n, ...call })),
    );
  });

  it("refuses other functions", () => {
    expect(() => decodeMultiVaultCall("0xa9059cbb")).toThrow();
    expect(() => decodeKernelExecute("0x12345678")).toThrow();
  });
});

describe("stub passkey signature", () => {
  it("has the shape of a real assertion with low s", () => {
    const [authenticatorData, clientDataJSON, location, , s, usePrecompiled] =
      decodeAbiParameters(
        [
          { type: "bytes" },
          { type: "string" },
          { type: "uint256" },
          { type: "uint256" },
          { type: "uint256" },
          { type: "bool" },
        ],
        stubPasskeySignature("dev.allaboard.fr"),
      );
    expect(size(authenticatorData)).toBe(37);
    expect(JSON.parse(clientDataJSON).type).toBe("webauthn.get");
    expect(clientDataJSON.indexOf('"type":"webauthn.get"')).toBe(Number(location));
    expect(s <= P256_N / 2n).toBe(true);
    expect(usePrecompiled).toBe(true);
  });
});

describe("profile link (ADR 0011 §2a)", () => {
  it("account atom id matches MultiVault.calculateAtomId on testnet", () => {
    // Checked on 2026-12-01: an atom the indexer types `Account`.
    const atom = accountAtom("0xff6feaca2138a5862db910eacf612d683586d839");
    expect(atom.data).toBe("0xFf6fEACA2138a5862DB910eAcf612D683586d839");
    expect(atom.id).toBe(
      "0x000a39433528361573fa19176a898846c1a752613f6ff2d1b3629e7992a5fbef",
    );
    // The pitfall: a hex-looking string is read as 20 raw bytes.
    expect(calculateAtomId(atom.data)).not.toBe(atom.id);
  });

  it("uses the registry linkedAccount predicate", () => {
    expect(LINKED_ACCOUNT_PREDICATE.id).toBe(linkedAccountId);
    expect(LINKED_ACCOUNT_PREDICATE.id).toBe(
      "0xd8a32acc6237ab21be285953b01508c7a22f523bf122aa3ab044b21d266c2c6c",
    );
  });

  it("links a person atom to the account atom", () => {
    const person = personAtom(
      "https://dev.allaboard.fr",
      "8f5c2a1e-4b7d-4c3a-9e2f-1a2b3c4d5e6f",
    );
    const account = accountAtom(ACCOUNT);
    const link = linkedAccountTriple(person.id, account.id);
    expect(link.subjectId).toBe(person.id);
    expect(link.objectId).toBe(account.id);
    expect(link.id).toMatch(/^0x[0-9a-f]{64}$/);
    expect(linkedAccountTriple(person.id, accountAtom(ACCOUNT.toLowerCase()).id).id).toBe(link.id);
  });
});

describe("verifying paymaster (golden: spike #205 phone test)", () => {
  /** Spike signer of the sponsored operations (throwaway testnet key). */
  const SPIKE_PAYMASTER_SIGNER = "0x6fF029672704cb6215e5D57a597d57bD29227044";

  it("hashes like VerifyingPaymaster.getHash and recovers the spike signer", async () => {
    for (const name of ["deposit", "redeem"] as const) {
      const op = userOperation(name);
      const [validUntil, validAfter] = decodeAbiParameters(
        [{ type: "uint48" }, { type: "uint48" }],
        slice(op.paymasterData, 0, 64),
      );
      const signature = slice(op.paymasterData, 64);
      const hash = verifyingPaymasterHash(op, PHONE_TEST.chainId, validUntil, validAfter);
      const signer = await recoverAddress({ hash: verifyingPaymasterDigest(hash), signature });
      expect(signer).toBe(SPIKE_PAYMASTER_SIGNER);
      expect(
        encodeVerifyingPaymasterData({ validUntil, validAfter, signature }),
      ).toBe(op.paymasterData);
    }
  });

  it("a changed call no longer matches the signature", async () => {
    const op = userOperation("redeem");
    const [validUntil, validAfter] = decodeAbiParameters(
      [{ type: "uint48" }, { type: "uint48" }],
      slice(op.paymasterData, 0, 64),
    );
    const hash = verifyingPaymasterHash(
      { ...op, callData: PHONE_TEST.ops.deposit.callData as Hex },
      PHONE_TEST.chainId,
      validUntil,
      validAfter,
    );
    const signer = await recoverAddress({
      hash: verifyingPaymasterDigest(hash),
      signature: slice(op.paymasterData, 64),
    });
    expect(signer).not.toBe(SPIKE_PAYMASTER_SIGNER);
  });

  it("stub data has the size of real data", () => {
    expect(size(stubVerifyingPaymasterData(1_800_000_000))).toBe(
      size(PHONE_TEST.ops.deposit.paymasterData as Hex),
    );
  });
});
