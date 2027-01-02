/**
 * Configuration of the member-account infrastructure (ADR 0011 §4, §5):
 * verifying paymaster and self-hosted Alto bundler. Off unless the bundler
 * URL, the paymaster address and its signer key are all set.
 */
import { getAddress, isAddress, isHex, parseEther, type Address, type Hex } from "viem";
import { INTUITION_TESTNET_MULTIVAULT_ADDRESS } from "../chain.js";

export const MEMBER_ACCOUNTS_CHAIN_ID = 13579;

/** Fixed deposit of one attestation (ADR 0011 §4), as in the spike. */
export const DEFAULT_ATTESTATION_DEPOSIT = "0.01";

/** Operations one device key may send over its 30 days (ADR 0011 §3a). */
export const DEFAULT_SESSION_KEY_QUOTA = 100;

/** An operation without receipt after this long means the bundler is stuck. */
export const DEFAULT_STUCK_AFTER_MS = 60_000;

export type MemberAccountsConfig =
  | { enabled: false; reason: string }
  | {
      enabled: true;
      chainId: number;
      rpcUrl: string | null;
      bundlerUrl: string;
      paymasterAddress: Address;
      /** Verifying signer of the paymaster. Not the certification operator key. */
      paymasterSignerKey: Hex;
      /** Alto executor wallet, read for its balance only. */
      executorAddress: Address | null;
      /** The only contract member operations may call (ADR 0011 §4). */
      multiVaultAddress: Address;
      /** Value of each attestation deposit, in wei. */
      attestationDepositWei: bigint;
      /** Rate limit policy of device session keys. */
      sessionKeyQuota: number;
      stuckAfterMs: number;
      pollMs: number;
    };

function positive(raw: string | undefined, fallback: number): number {
  const value = raw?.trim() ? Number(raw) : fallback;
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function loadMemberAccountsConfig(
  env: NodeJS.ProcessEnv = process.env,
): MemberAccountsConfig {
  const bundlerUrl = env.AA_BUNDLER_URL?.trim();
  const paymaster = env.AA_PAYMASTER_ADDRESS?.trim();
  const signerKey = env.AA_PAYMASTER_SIGNER_PRIVATE_KEY?.trim();
  const executor = env.AA_BUNDLER_EXECUTOR_ADDRESS?.trim();
  if (!bundlerUrl || !paymaster || !signerKey) {
    return {
      enabled: false,
      reason:
        "AA_BUNDLER_URL, AA_PAYMASTER_ADDRESS and AA_PAYMASTER_SIGNER_PRIVATE_KEY are required",
    };
  }
  if (!isAddress(paymaster)) {
    return { enabled: false, reason: "AA_PAYMASTER_ADDRESS is not an address" };
  }
  if (!isHex(signerKey) || signerKey.length !== 66) {
    return { enabled: false, reason: "AA_PAYMASTER_SIGNER_PRIVATE_KEY is not a 32-byte hex key" };
  }
  if (executor && !isAddress(executor)) {
    return { enabled: false, reason: "AA_BUNDLER_EXECUTOR_ADDRESS is not an address" };
  }
  const multiVault = env.INTUITION_MULTIVAULT_ADDRESS?.trim() || INTUITION_TESTNET_MULTIVAULT_ADDRESS;
  if (!isAddress(multiVault, { strict: false })) {
    return { enabled: false, reason: "INTUITION_MULTIVAULT_ADDRESS is not an address" };
  }
  let attestationDepositWei: bigint;
  try {
    attestationDepositWei = parseEther(
      env.AA_ATTESTATION_DEPOSIT?.trim() || DEFAULT_ATTESTATION_DEPOSIT,
    );
  } catch {
    return { enabled: false, reason: "AA_ATTESTATION_DEPOSIT is not an amount" };
  }
  if (attestationDepositWei <= 0n) {
    return { enabled: false, reason: "AA_ATTESTATION_DEPOSIT must be positive" };
  }
  const chainId = Number(env.INTUITION_NETWORK_ID?.trim() || MEMBER_ACCOUNTS_CHAIN_ID);
  if (chainId !== MEMBER_ACCOUNTS_CHAIN_ID) {
    return { enabled: false, reason: `only testnet ${MEMBER_ACCOUNTS_CHAIN_ID} is supported` };
  }
  return {
    enabled: true,
    chainId,
    rpcUrl: env.INTUITION_RPC_URL?.trim() || null,
    bundlerUrl,
    paymasterAddress: getAddress(paymaster),
    paymasterSignerKey: signerKey as Hex,
    executorAddress: executor ? getAddress(executor) : null,
    multiVaultAddress: getAddress(multiVault),
    attestationDepositWei,
    sessionKeyQuota: Math.floor(positive(env.AA_SESSION_KEY_QUOTA, DEFAULT_SESSION_KEY_QUOTA)),
    stuckAfterMs: positive(env.AA_BUNDLER_STUCK_AFTER_MS, DEFAULT_STUCK_AFTER_MS),
    pollMs: positive(env.AA_BUNDLER_POLL_MS, 10_000),
  };
}
