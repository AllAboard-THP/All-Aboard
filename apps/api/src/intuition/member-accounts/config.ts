/**
 * Configuration of the member-account infrastructure (ADR 0011 §4, §5):
 * verifying paymaster and self-hosted Alto bundler. Off unless the bundler
 * URL, the paymaster address and its signer key are all set.
 */
import { getAddress, isAddress, isHex, type Address, type Hex } from "viem";

export const MEMBER_ACCOUNTS_CHAIN_ID = 13579;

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
    stuckAfterMs: positive(env.AA_BUNDLER_STUCK_AFTER_MS, DEFAULT_STUCK_AFTER_MS),
    pollMs: positive(env.AA_BUNDLER_POLL_MS, 10_000),
  };
}
