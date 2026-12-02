/**
 * Member smart accounts (ADR 0011): ZeroDev Kernel v3.3 owned by a passkey
 * through the WebAuthn validator 0.0.3, on EntryPoint v0.7.
 *
 * Pure code: no secrets, no network. Golden tests replay the real operations
 * of spike #205 (phone test, 2026-11-30), so a change in any byte here shows
 * up as a different address, call or hash than the one on-chain.
 */
import {
  concat,
  decodeAbiParameters,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionData,
  encodePacked,
  getAddress,
  getContractAddress,
  hashMessage,
  keccak256,
  pad,
  parseAbi,
  sha256,
  size,
  slice,
  stringToHex,
  toHex,
  type Address,
} from "viem";
import {
  getUserOperationHash,
  type UserOperation,
} from "viem/account-abstraction";
import { calculateAtomId, calculateTripleId } from "@0xintuition/ids";
import {
  linkedAccountAtomData,
  linkedAccountId,
} from "@0xintuition/predicates/linkedAccount";

import type { AtomTerm, Hex, TripleTerm } from "./index.js";

/** Same address on testnet and, once replayed, on mainnet (spike #205). */
export const ENTRY_POINT_V07: Address =
  "0x0000000071727De22E5E9d8BAf0edAc6f37da032";

export const KERNEL_V3_3 = {
  implementation: "0xd6CEDDe84be40893d153Be9d467CD6aD37875b28",
  factory: "0x2577507b78c2008Ff367261CB6285d44ba5eF2E9",
  /** Hash of the ERC-1967 proxy creation code pointing at `implementation`. */
  proxyInitCodeHash:
    "0xc452397f1e7518f8cea0566ac057e243bb1643f6298aba8eec8cdee78ee3b3dd",
} as const satisfies Record<string, Hex>;

export const PASSKEY_VALIDATOR_V0_0_3: Address =
  "0x7ab16Ff354AcB328452F1D445b3Ddee9a91e9e69";

/**
 * Stored with each member account (`member_accounts.factory_version`): the
 * address depends on the factory, the implementation and the validator.
 */
export const MEMBER_ACCOUNT_FACTORY_VERSION = "kernel-3.3+passkey-0.0.3";

/** Kernel module type of a validator, first byte of a validator id. */
const VALIDATOR_TYPE_SECONDARY = "0x01";

const kernelAbi = parseAbi([
  "function initialize(bytes21 rootValidator, address hook, bytes validatorData, bytes hookData, bytes[] initConfig)",
  "function createAccount(bytes data, bytes32 salt) payable returns (address)",
  "function execute(bytes32 mode, bytes executionCalldata) payable",
]);

const multiVaultAbi = parseAbi([
  "function deposit(address receiver, bytes32 termId, uint256 curveId, uint256 minShares) payable returns (uint256)",
  "function redeem(address receiver, bytes32 termId, uint256 curveId, uint256 shares, uint256 minAssets) returns (uint256)",
]);

/** The P-256 public key of a passkey, and its WebAuthn credential id. */
export type PasskeyPublicKey = {
  x: bigint;
  y: bigint;
  /** `PublicKeyCredential.id`: base64url, no padding. */
  credentialId: string;
};

/** One call made by the account. */
export type AccountCall = {
  to: Address;
  value?: bigint;
  data?: Hex;
};

const BASE64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Decodes base64url (padding optional); throws on any other character. */
export function base64UrlToBytes(input: string): Uint8Array {
  const clean = input.replace(/=+$/, "");
  if (!/^[A-Za-z0-9_-]*$/.test(clean) || clean.length % 4 === 1) {
    throw new Error("Invalid base64url string");
  }
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    buffer = (buffer << 6) | BASE64URL.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(out);
}

/** Encodes bytes as base64url without padding (the WebAuthn challenge form). */
export function bytesToBase64Url(bytes: Uint8Array): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += BASE64URL[(buffer >> bits) & 0x3f];
    }
  }
  if (bits > 0) out += BASE64URL[(buffer << (6 - bits)) & 0x3f];
  return out;
}

function hexToBytes(hex: Hex): Uint8Array {
  const body = hex.slice(2);
  if (body.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(body)) {
    throw new Error("Invalid hex string");
  }
  const out = new Uint8Array(body.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(body.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** `keccak256` of the raw credential id, as the validator stores it. */
export function authenticatorIdHash(credentialId: string): Hex {
  return keccak256(toHex(base64UrlToBytes(credentialId)));
}

/** Install data of the passkey validator: `((x, y), authenticatorIdHash)`. */
export function passkeyValidatorData(key: PasskeyPublicKey): Hex {
  return encodeAbiParameters(
    [
      {
        type: "tuple",
        components: [
          { name: "x", type: "uint256" },
          { name: "y", type: "uint256" },
        ],
      },
      { type: "bytes32" },
    ],
    [{ x: key.x, y: key.y }, authenticatorIdHash(key.credentialId)],
  );
}

/** `Kernel.initialize` with the passkey as root validator, no hook. */
export function kernelInitData(key: PasskeyPublicKey): Hex {
  return encodeFunctionData({
    abi: kernelAbi,
    functionName: "initialize",
    args: [
      concat([VALIDATOR_TYPE_SECONDARY, PASSKEY_VALIDATOR_V0_0_3]),
      "0x0000000000000000000000000000000000000000",
      passkeyValidatorData(key),
      "0x",
      [],
    ],
  });
}

/**
 * Counterfactual address of the member's account. The factory deploys an
 * ERC-1967 proxy with CREATE2 and salt `keccak256(initData ‖ index)`, so the
 * address is known before the first operation deploys it.
 */
export function memberAccountAddress(key: PasskeyPublicKey, index = 0n): Address {
  const salt = keccak256(
    concat([kernelInitData(key), toHex(index, { size: 32 })]),
  );
  return getContractAddress({
    opcode: "CREATE2",
    from: KERNEL_V3_3.factory,
    salt,
    bytecodeHash: KERNEL_V3_3.proxyInitCodeHash,
  });
}

/** `factory` and `factoryData` of the first user operation (deploys the account). */
export function memberAccountFactory(
  key: PasskeyPublicKey,
  index = 0n,
): { factory: Address; factoryData: Hex } {
  return {
    factory: KERNEL_V3_3.factory,
    factoryData: encodeFunctionData({
      abi: kernelAbi,
      functionName: "createAccount",
      args: [kernelInitData(key), toHex(index, { size: 32 })],
    }),
  };
}

/**
 * EntryPoint nonce key for operations validated by the root passkey:
 * mode (1 byte) ‖ validator type (1 byte, 0 = root) ‖ validator (20 bytes) ‖ key (2 bytes).
 * Pass it to `EntryPoint.getNonce(account, key)`.
 */
export const ROOT_PASSKEY_NONCE_KEY: bigint = BigInt(
  concat(["0x0000", PASSKEY_VALIDATOR_V0_0_3, "0x0000"]),
);

/** `Kernel.execute`: one call (mode 0x00…) or a batch (mode 0x01…). */
export function encodeKernelExecute(calls: AccountCall[]): Hex {
  if (calls.length === 0) {
    throw new Error("An operation needs at least one call");
  }
  if (calls.length === 1) {
    const call = calls[0]!;
    return encodeFunctionData({
      abi: kernelAbi,
      functionName: "execute",
      args: [
        pad("0x00", { dir: "right", size: 32 }),
        encodePacked(
          ["address", "uint256", "bytes"],
          [call.to, call.value ?? 0n, call.data ?? "0x"],
        ),
      ],
    });
  }
  return encodeFunctionData({
    abi: kernelAbi,
    functionName: "execute",
    args: [
      pad("0x01", { dir: "right", size: 32 }),
      encodeAbiParameters(
        [
          {
            type: "tuple[]",
            components: [
              { name: "target", type: "address" },
              { name: "value", type: "uint256" },
              { name: "callData", type: "bytes" },
            ],
          },
        ],
        [
          calls.map((call) => ({
            target: call.to,
            value: call.value ?? 0n,
            callData: call.data ?? "0x",
          })),
        ],
      ),
    ],
  });
}

export type MultiVaultPosition = {
  multiVault: Address;
  /** The member's own account: the session-key policy only allows this. */
  receiver: Address;
  termId: Hex;
  curveId?: bigint;
};

/** Deposit `assets` (sent as value) on a term: an attestation or a vote. */
export function multiVaultDepositCall(
  position: MultiVaultPosition,
  assets: bigint,
  minShares = 0n,
): AccountCall {
  return {
    to: position.multiVault,
    value: assets,
    data: encodeFunctionData({
      abi: multiVaultAbi,
      functionName: "deposit",
      args: [position.receiver, position.termId, position.curveId ?? 1n, minShares],
    }),
  };
}

/** Redeem `shares` of a term back to the account: a withdrawal. */
export function multiVaultRedeemCall(
  position: MultiVaultPosition,
  shares: bigint,
  minAssets = 0n,
): AccountCall {
  return {
    to: position.multiVault,
    data: encodeFunctionData({
      abi: multiVaultAbi,
      functionName: "redeem",
      args: [
        position.receiver,
        position.termId,
        position.curveId ?? 1n,
        shares,
        minAssets,
      ],
    }),
  };
}

/** Hash the passkey signs (WebAuthn challenge = these 32 bytes). */
export function memberUserOperationHash(
  userOperation: UserOperation<"0.7">,
  chainId: number,
): Hex {
  return getUserOperationHash({
    userOperation: { ...userOperation, signature: "0x" },
    entryPointAddress: ENTRY_POINT_V07,
    entryPointVersion: "0.7",
    chainId,
  });
}

/**
 * Placeholder signature for gas estimation: the shape of a real assertion
 * (37-byte authenticator data with UP and UV, a browser-like client data JSON
 * of typical length, low-s `r` and `s`). It fails validation without
 * reverting, which is what `eth_estimateUserOperationGas` expects.
 */
export function stubPasskeySignature(rpId = "allaboard.fr"): Hex {
  const authenticatorData = concat([sha256(stringToHex(rpId)), "0x05", "0x00000000"]);
  const challenge = bytesToBase64Url(new Uint8Array(32).fill(0xaa));
  const clientDataJSON = JSON.stringify({
    type: "webauthn.get",
    challenge,
    origin: `https://${rpId}`,
    crossOrigin: false,
  });
  const half = P256_N / 2n;
  const der = (value: bigint) => {
    const hex = value.toString(16).padStart(64, "0");
    return `0220${hex}`;
  };
  return encodePasskeySignature({
    authenticatorData,
    clientDataJSON,
    signature: `0x3044${der(half - 1n)}${der(half - 2n)}` as Hex,
  });
}

/** Calls of a `Kernel.execute` (single or batch mode). Throws on anything else. */
export function decodeKernelExecute(callData: Hex): AccountCall[] {
  const { functionName, args } = decodeFunctionData({ abi: kernelAbi, data: callData });
  if (functionName !== "execute") throw new Error(`Not Kernel.execute: ${functionName}`);
  const [mode, executionCalldata] = args as readonly [Hex, Hex];
  const callType = slice(mode, 0, 1);
  if (BigInt(slice(mode, 1, 32)) !== 0n) {
    throw new Error("Unsupported Kernel execution mode");
  }
  if (callType === "0x00") {
    if (size(executionCalldata) < 52) throw new Error("Truncated single call");
    return [
      {
        to: getAddress(slice(executionCalldata, 0, 20)),
        value: BigInt(slice(executionCalldata, 20, 52)),
        data: size(executionCalldata) > 52 ? slice(executionCalldata, 52) : "0x",
      },
    ];
  }
  if (callType === "0x01") {
    const [calls] = decodeAbiParameters(
      [
        {
          type: "tuple[]",
          components: [
            { name: "target", type: "address" },
            { name: "value", type: "uint256" },
            { name: "callData", type: "bytes" },
          ],
        },
      ],
      executionCalldata,
    );
    return calls.map((call) => ({
      to: getAddress(call.target),
      value: call.value,
      data: call.callData,
    }));
  }
  throw new Error(`Unsupported Kernel call type ${callType}`);
}

export type DecodedMultiVaultCall =
  | {
      functionName: "deposit";
      receiver: Address;
      termId: Hex;
      curveId: bigint;
      minShares: bigint;
    }
  | {
      functionName: "redeem";
      receiver: Address;
      termId: Hex;
      curveId: bigint;
      shares: bigint;
      minAssets: bigint;
    };

/** MultiVault `deposit` or `redeem` arguments; throws on any other function. */
export function decodeMultiVaultCall(data: Hex): DecodedMultiVaultCall {
  const decoded = decodeFunctionData({ abi: multiVaultAbi, data });
  if (decoded.functionName === "deposit") {
    const [receiver, termId, curveId, minShares] = decoded.args;
    return { functionName: "deposit", receiver: getAddress(receiver), termId, curveId, minShares };
  }
  const [receiver, termId, curveId, shares, minAssets] = decoded.args;
  return {
    functionName: "redeem",
    receiver: getAddress(receiver),
    termId,
    curveId,
    shares,
    minAssets,
  };
}

/** The `challenge` to pass to `navigator.credentials.get` for a user operation. */
export function webAuthnChallenge(userOpHash: Hex): string {
  return bytesToBase64Url(hexToBytes(userOpHash));
}

const P256_N = BigInt(
  "0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551",
);

function readDerInteger(bytes: Uint8Array, offset: number): [bigint, number] {
  if (bytes[offset] !== 0x02) throw new Error("Invalid DER signature");
  const length = bytes[offset + 1]!;
  if (length === 0 || length > 33) throw new Error("Invalid DER signature");
  let value = 0n;
  for (let i = 0; i < length; i += 1) {
    value = (value << 8n) | BigInt(bytes[offset + 2 + i]!);
  }
  return [value, offset + 2 + length];
}

/**
 * Parses the DER signature WebAuthn returns into `r`, `s`, with `s` moved to
 * the lower half of the curve order (the validator rejects high `s`).
 */
export function parseP256DerSignature(der: Hex | Uint8Array): { r: bigint; s: bigint } {
  const bytes = typeof der === "string" ? hexToBytes(der) : der;
  if (bytes[0] !== 0x30 || bytes[1] !== bytes.length - 2) {
    throw new Error("Invalid DER signature");
  }
  const [r, afterR] = readDerInteger(bytes, 2);
  const [s, end] = readDerInteger(bytes, afterR);
  if (end !== bytes.length || r === 0n || s === 0n || r >= P256_N || s >= P256_N) {
    throw new Error("Invalid DER signature");
  }
  return { r, s: s > P256_N / 2n ? P256_N - s : s };
}

export type WebAuthnAssertion = {
  /** `response.authenticatorData`. */
  authenticatorData: Hex | Uint8Array;
  /** `response.clientDataJSON`, decoded as UTF-8 text. */
  clientDataJSON: string;
  /** `response.signature` (DER). */
  signature: Hex | Uint8Array;
};

/**
 * Checks that the assertion signs this user operation: the type is
 * `webauthn.get` and the challenge is the hash. Run it before encoding.
 */
export function assertionMatchesUserOp(
  clientDataJSON: string,
  userOpHash: Hex,
): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(clientDataJSON);
  } catch {
    return false;
  }
  const data = parsed as { type?: unknown; challenge?: unknown };
  return (
    data.type === "webauthn.get" &&
    data.challenge === webAuthnChallenge(userOpHash)
  );
}

/**
 * User operation signature for the passkey validator 0.0.3. With
 * `usePrecompiled`, the validator checks P-256 through RIP-7212 (about
 * 330,000 gas less per operation on Intuition, spike #205).
 */
export function encodePasskeySignature(
  assertion: WebAuthnAssertion,
  usePrecompiled = true,
): Hex {
  const responseTypeLocation = assertion.clientDataJSON.lastIndexOf(
    '"type":"webauthn.get"',
  );
  if (responseTypeLocation < 0) {
    throw new Error("clientDataJSON is not a webauthn.get response");
  }
  const { r, s } = parseP256DerSignature(assertion.signature);
  const authenticatorData =
    typeof assertion.authenticatorData === "string" ?
      assertion.authenticatorData
    : toHex(assertion.authenticatorData);
  return encodeAbiParameters(
    [
      { name: "authenticatorData", type: "bytes" },
      { name: "clientDataJSON", type: "string" },
      { name: "responseTypeLocation", type: "uint256" },
      { name: "r", type: "uint256" },
      { name: "s", type: "uint256" },
      { name: "usePrecompiled", type: "bool" },
    ],
    [
      authenticatorData,
      assertion.clientDataJSON,
      BigInt(responseTypeLocation),
      r,
      s,
      usePrecompiled,
    ],
  );
}

/** `linkedAccount` from the registry (ADR 0011 §2a). */
export const LINKED_ACCOUNT_PREDICATE: AtomTerm = {
  data: linkedAccountAtomData,
  id: linkedAccountId as Hex,
};

/**
 * Account atom: the EIP-55 checksummed address as a UTF-8 string, the form the
 * hosted indexer types `Account`. The bytes are passed as hex on purpose:
 * `calculateAtomId("0x…")` would read the address as 20 raw bytes instead.
 */
export function accountAtom(address: string): AtomTerm {
  const data = getAddress(address);
  return { data, id: calculateAtomId(stringToHex(data)) as Hex };
}

/** `(person) linkedAccount (account)`: which member owns the address. */
export function linkedAccountTriple(
  personAtomId: Hex,
  accountAtomId: Hex,
): TripleTerm {
  return {
    subjectId: personAtomId,
    predicateId: LINKED_ACCOUNT_PREDICATE.id,
    objectId: accountAtomId,
    id: calculateTripleId(
      personAtomId,
      LINKED_ACCOUNT_PREDICATE.id,
      accountAtomId,
    ) as Hex,
  };
}

/** Sponsorship window and signature appended after the paymaster gas limits. */
export type VerifyingPaymasterData = {
  validUntil: number;
  validAfter: number;
  signature: Hex;
};

export type SponsoredUserOperation = Omit<UserOperation<"0.7">, "signature"> & {
  paymaster: Address;
  paymasterVerificationGasLimit: bigint;
  paymasterPostOpGasLimit: bigint;
};

/**
 * `VerifyingPaymaster.getHash` (eth-infinitism 0.7.0), computed offline. The
 * paymaster accepts the operation when its verifying signer signed this hash
 * as an EIP-191 message (`toEthSignedMessageHash`).
 */
export function verifyingPaymasterHash(
  userOperation: SponsoredUserOperation,
  chainId: number,
  validUntil: number,
  validAfter: number,
): Hex {
  const initCode =
    userOperation.factory && userOperation.factoryData ?
      concat([userOperation.factory, userOperation.factoryData])
    : "0x";
  const accountGasLimits = concat([
    toHex(userOperation.verificationGasLimit, { size: 16 }),
    toHex(userOperation.callGasLimit, { size: 16 }),
  ]);
  const paymasterGasLimits = BigInt(
    concat([
      toHex(userOperation.paymasterVerificationGasLimit, { size: 16 }),
      toHex(userOperation.paymasterPostOpGasLimit, { size: 16 }),
    ]),
  );
  const gasFees = concat([
    toHex(userOperation.maxPriorityFeePerGas, { size: 16 }),
    toHex(userOperation.maxFeePerGas, { size: 16 }),
  ]);
  return keccak256(
    encodeAbiParameters(
      [
        { type: "address" },
        { type: "uint256" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "uint256" },
        { type: "uint256" },
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
        { type: "uint48" },
        { type: "uint48" },
      ],
      [
        userOperation.sender,
        userOperation.nonce,
        keccak256(initCode),
        keccak256(userOperation.callData),
        accountGasLimits,
        paymasterGasLimits,
        userOperation.preVerificationGas,
        gasFees,
        BigInt(chainId),
        userOperation.paymaster,
        validUntil,
        validAfter,
      ],
    ),
  );
}

/** The digest the verifying signer signs (EIP-191 over the paymaster hash). */
export function verifyingPaymasterDigest(paymasterHash: Hex): Hex {
  return hashMessage({ raw: paymasterHash });
}

/** `paymasterData`: `abi.encode(validUntil, validAfter)` then the 65-byte signature. */
export function encodeVerifyingPaymasterData(data: VerifyingPaymasterData): Hex {
  return concat([
    encodeAbiParameters(
      [{ type: "uint48" }, { type: "uint48" }],
      [data.validUntil, data.validAfter],
    ),
    data.signature,
  ]);
}

/** Placeholder `paymasterData` for gas estimation (same length as the real one). */
export function stubVerifyingPaymasterData(validUntil: number, validAfter = 0): Hex {
  return encodeVerifyingPaymasterData({
    validUntil,
    validAfter,
    signature: `0x${"ff".repeat(64)}1b`,
  });
}
