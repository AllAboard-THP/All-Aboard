/**
 * Device session keys (ADR 0011 §3a): a secp256k1 key generated in the
 * browser becomes a Kernel v3.3 *permission* of the member's account, limited
 * on-chain by ZeroDev's call, timestamp and rate limit policies. One passkey
 * prompt approves it; then the key signs votes and +1s alone.
 *
 * Pure code, no secrets, no network. Byte layouts follow `@zerodev/sdk` 5.5
 * and `@zerodev/permissions` 5.6 as used in spike #205; golden tests replay
 * the spike's session-key operations read back from testnet.
 */
import {
  concat,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  hashMessage,
  hashTypedData,
  keccak256,
  pad,
  parseAbi,
  slice,
  toFunctionSelector,
  toHex,
  zeroAddress,
  type Address,
} from "viem";
import type { Hex } from "./index.js";

/** ZeroDev permission contracts, deployed on testnet (mainnet: replayed, #217). */
export const SESSION_KEY_CONTRACTS = {
  ecdsaSigner: "0x6A6F069E2a08c2468e7724Ab3250CdBFBA14D4FF",
  callPolicy: "0x85770b902D1e503D5f5141d9eaC16d0d08eEaDd2",
  timestampPolicy: "0xB9f8f524bE6EcD8C945b1b87f9ae5C192FdCE20F",
  rateLimitPolicy: "0xf63d4139B25c836334edD76641356c6b74C86873",
} as const satisfies Record<string, Address>;

/** Session keys live 30 days (ADR 0011 §3a). */
export const SESSION_KEY_TTL_SECONDS = 30 * 24 * 60 * 60;

/** Policy flag "for all validation" (user operations and ERC-1271). */
const POLICY_FLAG = "0x0000";
/** Kernel validator type of a permission, first byte of its validation id. */
const VALIDATOR_TYPE_PERMISSION = "0x02";
const MODE_DEFAULT = "0x00";
const MODE_ENABLE = "0x01";
/** Call type of a call-policy permission: a plain call (each call of a batch too). */
const CALL_TYPE_CALL = "0x00";
const PARAM_EQUAL = 0;

const KERNEL_EXECUTE_SELECTOR = toFunctionSelector(
  "function execute(bytes32 mode, bytes executionCalldata)",
);
const DEPOSIT_SELECTOR = toFunctionSelector(
  "function deposit(address receiver, bytes32 termId, uint256 curveId, uint256 minShares)",
);
const REDEEM_SELECTOR = toFunctionSelector(
  "function redeem(address receiver, bytes32 termId, uint256 curveId, uint256 shares, uint256 minAssets)",
);

const kernelAbi = parseAbi([
  "function uninstallValidation(bytes21 vId, bytes deinitData, bytes hookDeinitData) payable",
]);

/** What the account lets one device do. */
export type SessionKeyPolicy = {
  /** The member's account: the only allowed receiver. */
  account: Address;
  multiVault: Address;
  /** Address of the browser's secp256k1 key. */
  sessionKey: Address;
  /** Highest value of one deposit (the fixed attestation deposit). */
  depositCap: bigint;
  /** Unix seconds; the key stops working after this. */
  validUntil: number;
  /** Operations over the key's life (rate limit policy, no reset). */
  quota: number;
};

function callPolicyData(policy: SessionKeyPolicy): Hex {
  const receiverRule = {
    condition: PARAM_EQUAL,
    offset: 0n,
    params: [pad(policy.account.toLowerCase() as Hex, { size: 32 })],
  };
  const permission = (selector: Hex, valueLimit: bigint) => ({
    callType: CALL_TYPE_CALL as Hex,
    target: policy.multiVault,
    selector,
    valueLimit,
    rules: [receiverRule],
  });
  return encodeAbiParameters(
    [
      {
        name: "permission",
        type: "tuple[]",
        components: [
          { name: "callType", type: "bytes1" },
          { name: "target", type: "address" },
          { name: "selector", type: "bytes4" },
          { name: "valueLimit", type: "uint256" },
          {
            name: "rules",
            type: "tuple[]",
            components: [
              { name: "condition", type: "uint8" },
              { name: "offset", type: "uint64" },
              { name: "params", type: "bytes32[]" },
            ],
          },
        ],
      },
    ],
    [[permission(DEPOSIT_SELECTOR, policy.depositCap), permission(REDEEM_SELECTOR, 0n)]],
  );
}

/** Each policy as `flag ‖ address ‖ data`, in install order. */
function policyEntries(policy: SessionKeyPolicy): Hex[] {
  return [
    concat([POLICY_FLAG, SESSION_KEY_CONTRACTS.callPolicy, callPolicyData(policy)]),
    concat([
      POLICY_FLAG,
      SESSION_KEY_CONTRACTS.timestampPolicy,
      encodeAbiParameters([{ type: "uint48" }, { type: "uint48" }], [0, policy.validUntil]),
    ]),
    concat([
      POLICY_FLAG,
      SESSION_KEY_CONTRACTS.rateLimitPolicy,
      // interval (0: no reset) ‖ count ‖ startAt, 6 bytes each.
      concat([toHex(0, { size: 6 }), toHex(policy.quota, { size: 6 }), toHex(0, { size: 6 })]),
    ]),
  ];
}

/** Install data of the permission: policies, then the ECDSA signer and its key. */
export function sessionKeyValidatorData(policy: SessionKeyPolicy): Hex {
  return encodeAbiParameters(
    [{ type: "bytes[]" }],
    [
      [
        ...policyEntries(policy),
        concat([POLICY_FLAG, SESSION_KEY_CONTRACTS.ecdsaSigner, policy.sessionKey]),
      ].map((entry) => entry.toLowerCase() as Hex),
    ],
  );
}

/** 4-byte permission id, as `toPermissionValidator` derives it. */
export function sessionKeyPermissionId(policy: SessionKeyPolicy): Hex {
  const policyId = encodeAbiParameters([{ type: "bytes[]" }], [policyEntries(policy)]);
  const signerId = encodeAbiParameters(
    [{ type: "bytes" }],
    [concat([SESSION_KEY_CONTRACTS.ecdsaSigner, getAddress(policy.sessionKey)])],
  );
  return slice(
    keccak256(encodeAbiParameters([{ type: "bytes[]" }], [[policyId, POLICY_FLAG, signerId]])),
    0,
    4,
  );
}

/** Kernel validation id: `0x02 ‖ permissionId`, right-padded to 21 bytes. */
export function sessionKeyValidationId(permissionId: Hex): Hex {
  return concat([VALIDATOR_TYPE_PERMISSION, pad(permissionId, { size: 20, dir: "right" })]);
}

/**
 * EntryPoint nonce key of an operation signed by the session key. Enable mode
 * carries the install data in the signature (first operation of the key).
 */
export function sessionKeyNonceKey(permissionId: Hex, enable: boolean, key = 0): bigint {
  return BigInt(
    concat([
      enable ? MODE_ENABLE : MODE_DEFAULT,
      VALIDATOR_TYPE_PERMISSION,
      pad(permissionId, { size: 20, dir: "right" }),
      toHex(key, { size: 2 }),
    ]),
  );
}

/** Gives the permission access to `Kernel.execute` (no executor, no hook). */
export const SESSION_KEY_SELECTOR_DATA: Hex = concat([
  KERNEL_EXECUTE_SELECTOR,
  zeroAddress,
  zeroAddress,
  encodeAbiParameters([{ type: "bytes" }, { type: "bytes" }], ["0xff", "0x0000"]),
]);

/**
 * EIP-712 hash the root passkey signs to approve the key (WebAuthn challenge
 * = these 32 bytes). `kernelNonce` is `Kernel.currentNonce()`, 1 for an
 * account not deployed yet. It does not depend on the user operation, so it
 * can be signed before the operation is built.
 */
export function sessionKeyEnableHash(
  policy: SessionKeyPolicy,
  chainId: number,
  kernelNonce: number,
): Hex {
  return hashTypedData({
    domain: {
      name: "Kernel",
      version: "0.3.3",
      chainId,
      verifyingContract: getAddress(policy.account),
    },
    types: {
      Enable: [
        { name: "validationId", type: "bytes21" },
        { name: "nonce", type: "uint32" },
        { name: "hook", type: "address" },
        { name: "validatorData", type: "bytes" },
        { name: "hookData", type: "bytes" },
        { name: "selectorData", type: "bytes" },
      ],
    },
    primaryType: "Enable",
    message: {
      validationId: sessionKeyValidationId(sessionKeyPermissionId(policy)),
      nonce: kernelNonce,
      hook: zeroAddress,
      validatorData: sessionKeyValidatorData(policy),
      hookData: "0x",
      selectorData: SESSION_KEY_SELECTOR_DATA,
    },
  });
}

/** The 32 bytes the browser's key signs for a user operation (EIP-191 of the hash). */
export function sessionKeyDigest(userOpHash: Hex): Hex {
  return hashMessage({ raw: userOpHash });
}

/** Placeholder ECDSA signature of the ZeroDev SDK, for gas estimation. */
const DUMMY_ECDSA_SIGNATURE: Hex =
  "0xfffffffffffffffffffffffffffffff0000000000000000000000000000000007aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1c";

/**
 * User operation signature for the permission: `0xff ‖ ecdsa` (no policy
 * needs signature data). In enable mode, prefixed by the install data and the
 * passkey's approval: `hook ‖ abi(validatorData, hookData, selectorData,
 * enableSig, userOpSig)`.
 */
export function encodeSessionKeySignature(options: {
  /** 65-byte secp256k1 signature of {@link sessionKeyDigest}; omit for a placeholder. */
  ecdsaSignature?: Hex;
  /** Install the permission with this operation. */
  enable?: { policy: SessionKeyPolicy; passkeySignature: Hex };
}): Hex {
  const userOpSig = concat(["0xff", options.ecdsaSignature ?? DUMMY_ECDSA_SIGNATURE]);
  if (!options.enable) return userOpSig;
  return concat([
    zeroAddress,
    encodeAbiParameters(
      [
        { type: "bytes" },
        { type: "bytes" },
        { type: "bytes" },
        { type: "bytes" },
        { type: "bytes" },
      ],
      [
        sessionKeyValidatorData(options.enable.policy),
        "0x",
        SESSION_KEY_SELECTOR_DATA,
        options.enable.passkeySignature,
        userOpSig,
      ],
    ),
  ]);
}

/** Self-call that removes the device's permission (signed by the root passkey). */
export function uninstallSessionKeyCall(policy: SessionKeyPolicy): {
  to: Address;
  value: bigint;
  data: Hex;
} {
  return {
    to: getAddress(policy.account),
    value: 0n,
    data: encodeFunctionData({
      abi: kernelAbi,
      functionName: "uninstallValidation",
      args: [
        sessionKeyValidationId(sessionKeyPermissionId(policy)),
        sessionKeyValidatorData(policy),
        "0x",
      ],
    }),
  };
}
