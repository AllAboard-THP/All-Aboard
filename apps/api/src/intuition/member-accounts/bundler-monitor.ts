/**
 * Watches the operations the API sent to Alto. In the spike, Alto once took
 * operations out of its mempool and never bundled them, with no error
 * (spike #205, "Bundler incident"). An operation without receipt after
 * `stuckAfterMs` marks the bundler stuck; Alto's container healthcheck reads
 * that from `/health` and the orchestrator restarts it.
 */
import type { Hex } from "viem";
import type { BundlerClient, UserOperationReceiptSummary } from "./bundler-client.js";

/** Stop tracking an operation after this long: it is reported as lost. */
export const FORGET_AFTER_MS = 10 * 60 * 1000;

export type BundlerState = "unknown" | "ok" | "stuck" | "unreachable";

export type BundlerMonitorStatus = {
  state: BundlerState;
  /** Operations sent and not mined yet. */
  pending: number;
  /** Send time of the newest stuck operation; null when none is stuck. */
  stuckOpSubmittedAt: string | null;
  /** Operations dropped without receipt since the API started. */
  lost: number;
  checkedAt: string | null;
};

export type BundlerMonitor = {
  /** Call right after `eth_sendUserOperation` succeeded. */
  track(hash: Hex): void;
  /** One round: liveness, then a receipt lookup per pending operation. */
  check(): Promise<BundlerMonitorStatus>;
  status(): BundlerMonitorStatus;
};

export function createBundlerMonitor(options: {
  bundler: BundlerClient;
  chainId: number;
  stuckAfterMs: number;
  now?: () => number;
  onReceipt?: (hash: Hex, receipt: UserOperationReceiptSummary) => void;
  onLost?: (hash: Hex) => void;
}): BundlerMonitor {
  const now = options.now ?? Date.now;
  const pending = new Map<Hex, number>();
  let lost = 0;
  let current: BundlerMonitorStatus = {
    state: "unknown",
    pending: 0,
    stuckOpSubmittedAt: null,
    lost: 0,
    checkedAt: null,
  };

  return {
    track(hash) {
      pending.set(hash, now());
      current = { ...current, pending: pending.size };
    },
    async check() {
      const checkedAt = new Date(now()).toISOString();
      try {
        const chainId = await options.bundler.chainId();
        if (chainId !== options.chainId) throw new Error(`wrong chain ${chainId}`);
      } catch {
        current = { ...current, state: "unreachable", pending: pending.size, lost, checkedAt };
        return current;
      }

      let newestStuck: number | null = null;
      for (const [hash, submittedAt] of [...pending]) {
        let receipt: UserOperationReceiptSummary | null = null;
        try {
          receipt = await options.bundler.getUserOperationReceipt(hash);
        } catch {
          // Counted below by age, like a missing receipt.
        }
        if (receipt) {
          pending.delete(hash);
          options.onReceipt?.(hash, receipt);
          continue;
        }
        const age = now() - submittedAt;
        if (age > FORGET_AFTER_MS) {
          pending.delete(hash);
          lost += 1;
          options.onLost?.(hash);
        } else if (age > options.stuckAfterMs) {
          newestStuck = Math.max(newestStuck ?? 0, submittedAt);
        }
      }

      current = {
        state: newestStuck === null ? "ok" : "stuck",
        pending: pending.size,
        stuckOpSubmittedAt:
          newestStuck === null ? null : new Date(newestStuck).toISOString(),
        lost,
        checkedAt,
      };
      return current;
    },
    status: () => current,
  };
}
