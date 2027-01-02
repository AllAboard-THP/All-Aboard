import {
  decodeAbiParameters,
  decodeFunctionData,
  getAddress,
  parseAbi,
  recoverAddress,
  slice,
  type Address,
} from "viem";
import { getUserOperationHash } from "viem/account-abstraction";
import { describe, expect, it } from "vitest";
import { ENTRY_POINT_V07, webAuthnChallenge } from "./account";
import type { Hex } from "./index";
import { SESSION_KEY_TEST } from "./session-keys.fixtures";
import {
  encodeSessionKeySignature,
  SESSION_KEY_CONTRACTS,
  SESSION_KEY_SELECTOR_DATA,
  sessionKeyDigest,
  sessionKeyEnableHash,
  sessionKeyNonceKey,
  sessionKeyPermissionId,
  sessionKeyValidationId,
  sessionKeyValidatorData,
  uninstallSessionKeyCall,
  type SessionKeyPolicy,
} from "./session-keys";

const MULTIVAULT = getAddress("0x2Ece8D4dEdcB9918A398528f3fa4688b1d2CAB91");

const POLICY: SessionKeyPolicy = {
  account: SESSION_KEY_TEST.account as Address,
  multiVault: MULTIVAULT,
  sessionKey: SESSION_KEY_TEST.sessionKey as Address,
  depositCap: BigInt(SESSION_KEY_TEST.depositCap),
  validUntil: SESSION_KEY_TEST.validUntil,
  quota: SESSION_KEY_TEST.quota,
};

const ENABLE = SESSION_KEY_TEST.ops.enable;
const REDEEM = SESSION_KEY_TEST.ops.redeem;

/** `hook ‖ abi(validatorData, hookData, selectorData, enableSig, userOpSig)`. */
function enablePayload() {
  const [validatorData, hookData, selectorData, enableSig, userOpSig] = decodeAbiParameters(
    [{ type: "bytes" }, { type: "bytes" }, { type: "bytes" }, { type: "bytes" }, { type: "bytes" }],
    slice(ENABLE.signature as Hex, 20),
  );
  return { validatorData, hookData, selectorData, enableSig, userOpSig };
}

function unpacked(op: typeof ENABLE | typeof REDEEM) {
  return {
    sender: op.sender as Address,
    nonce: BigInt(op.nonce),
    ...(op.initCode !== "0x" ?
      {
        factory: slice(op.initCode as Hex, 0, 20),
        factoryData: slice(op.initCode as Hex, 20),
      }
    : {}),
    callData: op.callData as Hex,
    verificationGasLimit: BigInt(slice(op.accountGasLimits as Hex, 0, 16)),
    callGasLimit: BigInt(slice(op.accountGasLimits as Hex, 16, 32)),
    preVerificationGas: BigInt(op.preVerificationGas),
    maxPriorityFeePerGas: BigInt(slice(op.gasFees as Hex, 0, 16)),
    maxFeePerGas: BigInt(slice(op.gasFees as Hex, 16, 32)),
    paymaster: slice(op.paymasterAndData as Hex, 0, 20),
    paymasterVerificationGasLimit: BigInt(slice(op.paymasterAndData as Hex, 20, 36)),
    paymasterPostOpGasLimit: BigInt(slice(op.paymasterAndData as Hex, 36, 52)),
    paymasterData: slice(op.paymasterAndData as Hex, 52),
    signature: "0x" as Hex,
  };
}

function userOpHash(op: typeof ENABLE | typeof REDEEM): Hex {
  return getUserOperationHash({
    userOperation: unpacked(op),
    entryPointAddress: ENTRY_POINT_V07,
    entryPointVersion: "0.7",
    chainId: 13579,
  });
}

describe("session keys (golden: spike #205 session-key run, on testnet)", () => {
  it("encodes the install data byte for byte", () => {
    expect(sessionKeyValidatorData(POLICY)).toBe(enablePayload().validatorData);
    expect(SESSION_KEY_SELECTOR_DATA).toBe(enablePayload().selectorData);
    expect(enablePayload().hookData).toBe("0x");
  });

  it("derives the permission id the account used", () => {
    expect(sessionKeyPermissionId(POLICY)).toBe(SESSION_KEY_TEST.permissionId);
    expect(sessionKeyValidationId(SESSION_KEY_TEST.permissionId)).toBe(
      "0x02095a3e4a00000000000000000000000000000000",
    );
  });

  it("uses enable mode first, default mode after", () => {
    const pId = SESSION_KEY_TEST.permissionId;
    expect(BigInt(ENABLE.nonce) >> 64n).toBe(sessionKeyNonceKey(pId, true));
    // The spike gave later operations their own 2-byte nonce key.
    expect(BigInt(REDEEM.nonce) >> 64n).toBe(sessionKeyNonceKey(pId, false, 1));
  });

  it("the passkey approved the Enable hash (Kernel nonce 1, fresh account)", () => {
    expect(webAuthnChallenge(sessionKeyEnableHash(POLICY, 13579, 1))).toBe(
      SESSION_KEY_TEST.enableChallenge,
    );
    // Another Kernel nonce gives another hash: an old approval cannot be replayed.
    expect(sessionKeyEnableHash(POLICY, 13579, 2)).not.toBe(sessionKeyEnableHash(POLICY, 13579, 1));
  });

  it("the session key signed EIP-191 of the user operation hash", async () => {
    for (const op of [ENABLE, REDEEM]) {
      const signature = op === ENABLE ? enablePayload().userOpSig : (op.signature as Hex);
      expect(slice(signature, 0, 1)).toBe("0xff");
      const signer = await recoverAddress({
        hash: sessionKeyDigest(userOpHash(op)),
        signature: slice(signature, 1),
      });
      expect(signer).toBe(SESSION_KEY_TEST.sessionKey);
    }
  });

  it("assembles both signatures exactly as sent", () => {
    const { enableSig, userOpSig } = enablePayload();
    expect(
      encodeSessionKeySignature({
        ecdsaSignature: slice(userOpSig, 1),
        enable: { policy: POLICY, passkeySignature: enableSig },
      }),
    ).toBe(ENABLE.signature);
    expect(encodeSessionKeySignature({ ecdsaSignature: slice(REDEEM.signature as Hex, 1) })).toBe(
      REDEEM.signature,
    );
    // Placeholder for estimation: same length as a real one.
    expect(encodeSessionKeySignature({}).length).toBe((REDEEM.signature as string).length);
  });

  it("uninstalls the same permission with its install data", () => {
    const call = uninstallSessionKeyCall(POLICY);
    expect(call.to).toBe(POLICY.account);
    const { functionName, args } = decodeFunctionData({
      abi: parseAbi([
        "function uninstallValidation(bytes21 vId, bytes deinitData, bytes hookDeinitData) payable",
      ]),
      data: call.data,
    });
    expect(functionName).toBe("uninstallValidation");
    expect(args).toEqual([
      sessionKeyValidationId(SESSION_KEY_TEST.permissionId),
      sessionKeyValidatorData(POLICY),
      "0x",
    ]);
  });

  it("changes the permission when any limit changes", () => {
    const base = sessionKeyPermissionId(POLICY);
    expect(sessionKeyPermissionId({ ...POLICY, quota: 5 })).not.toBe(base);
    expect(sessionKeyPermissionId({ ...POLICY, depositCap: 1n })).not.toBe(base);
    expect(sessionKeyPermissionId({ ...POLICY, validUntil: POLICY.validUntil + 1 })).not.toBe(base);
    expect(sessionKeyPermissionId({ ...POLICY, account: MULTIVAULT })).not.toBe(base);
    expect(SESSION_KEY_CONTRACTS.ecdsaSigner).toBe(getAddress(SESSION_KEY_CONTRACTS.ecdsaSigner));
  });
});
