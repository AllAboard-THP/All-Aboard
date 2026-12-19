/**
 * Sponsored balance of member accounts (ADR 0011 §4). A paymaster pays gas,
 * not the value sent with a call, so the operator keeps each account funded
 * for a quota of attestations and refills it. Redeemed TRUST stays in the
 * account and counts toward the quota. The app never shows this balance.
 */
import { and, asc, isNotNull } from "drizzle-orm";
import { formatEther, parseEther, type Hex } from "viem";
import type { AppDatabase } from "../../db/client.js";
import { memberAccounts, memberAccountTopUps } from "../../db/schema.js";
import type { IntuitionChain } from "../chain.js";
import type { IntuitionPublisherLog } from "../publisher.js";

/** Fixed attestation deposit of the spike (0.01 tTRUST) × a quota of 20. */
export const DEFAULT_TOP_UP_TARGET = "0.2";
/** Refill once fewer than 5 attestations are left. */
export const DEFAULT_TOP_UP_BELOW = "0.05";
/** Bounds what one run can spend if something goes wrong. */
export const MAX_TOP_UPS_PER_RUN = 20;

export type TopUpConfig = { targetWei: bigint; belowWei: bigint };

function ether(raw: string | undefined, fallback: string): bigint {
  const value = raw?.trim() || fallback;
  try {
    const wei = parseEther(value);
    return wei > 0n ? wei : parseEther(fallback);
  } catch {
    return parseEther(fallback);
  }
}

export function loadTopUpConfig(env: NodeJS.ProcessEnv = process.env): TopUpConfig {
  const targetWei = ether(env.AA_ACCOUNT_TOP_UP_TARGET, DEFAULT_TOP_UP_TARGET);
  const belowWei = ether(env.AA_ACCOUNT_TOP_UP_BELOW, DEFAULT_TOP_UP_BELOW);
  // A threshold above the target would send a top-up on every run.
  return { targetWei, belowWei: belowWei > targetWei ? targetWei : belowWei };
}

/** Amount to send so the account is back at the target, or 0n. */
export function topUpAmount(balance: bigint, config: TopUpConfig): bigint {
  return balance < config.belowWei ? config.targetWei - balance : 0n;
}

export type TopUpResult = { checked: number; toppedUp: number; errors: number };

/**
 * Refills every current, linked account under the threshold. Orphaned
 * accounts (owner passkey deleted) and accounts not yet linked to a profile
 * are skipped.
 */
export async function topUpMemberAccounts(
  db: AppDatabase,
  chain: Pick<IntuitionChain, "balanceOf" | "transfer">,
  options: { config: TopUpConfig; log?: IntuitionPublisherLog; maxTopUps?: number },
): Promise<TopUpResult> {
  const log = options.log ?? (() => {});
  const max = options.maxTopUps ?? MAX_TOP_UPS_PER_RUN;
  const result: TopUpResult = { checked: 0, toppedUp: 0, errors: 0 };

  const accounts = await db
    .select({ id: memberAccounts.id, address: memberAccounts.address })
    .from(memberAccounts)
    .where(and(isNotNull(memberAccounts.ownerCredentialId), isNotNull(memberAccounts.linkedAt)))
    .orderBy(asc(memberAccounts.createdAt));

  for (const account of accounts) {
    if (result.toppedUp >= max) {
      log("member_account_top_up_capped", { max });
      break;
    }
    result.checked += 1;
    try {
      const balance = await chain.balanceOf(account.address as Hex);
      const amount = topUpAmount(balance, options.config);
      if (amount === 0n) continue;
      const receipt = await chain.transfer(account.address as Hex, amount);
      await db.insert(memberAccountTopUps).values({
        accountId: account.id,
        amountWei: amount.toString(),
        txHash: receipt.hash,
      });
      result.toppedUp += 1;
      log("member_account_topped_up", {
        accountId: account.id,
        amount: formatEther(amount),
        txHash: receipt.hash,
      });
    } catch (err) {
      result.errors += 1;
      log("member_account_top_up_error", {
        accountId: account.id,
        error: (err instanceof Error ? err.message : String(err)).slice(0, 500),
      });
    }
  }
  return result;
}
