/**
 * Member-account infrastructure (ADR 0011 §4, §5): paymaster signer, Alto
 * client, bundler monitor and balance checks, started from `index.ts`.
 */
import {
  createPublicClient,
  formatEther,
  http,
  parseAbi,
  parseEther,
  type Address,
} from "viem";
import { ENTRY_POINT_V07 } from "@allaboard/blockchain";
import { intuitionTestnet } from "@0xintuition/deployments";
import { createBundlerClient, type BundlerClient } from "./bundler-client.js";
import {
  createBundlerMonitor,
  type BundlerMonitor,
  type BundlerMonitorStatus,
} from "./bundler-monitor.js";
import { loadMemberAccountsConfig, type MemberAccountsConfig } from "./config.js";
import { createPaymasterSigner, type PaymasterSigner } from "./paymaster-signer.js";

export * from "./bundler-client.js";
export * from "./bundler-monitor.js";
export * from "./config.js";
export * from "./paymaster-signer.js";
export * from "./accounts.js";
export * from "./top-ups.js";

/** Under these amounts (tTRUST), refill the wallet or the paymaster deposit. */
export const LOW_EXECUTOR_BALANCE = parseEther("0.1");
export const LOW_PAYMASTER_DEPOSIT = parseEther("0.1");
export const BALANCE_REFRESH_MS = 5 * 60 * 1000;

export type MemberAccountsStatus =
  | { state: "off"; reason: string }
  | {
      state: "on";
      bundler: BundlerMonitorStatus;
      executorBalance: string | null;
      paymasterDeposit: string | null;
      lowExecutorBalance: boolean | null;
      lowPaymasterDeposit: boolean | null;
    };

export type MemberAccountsInfra = {
  config: Extract<MemberAccountsConfig, { enabled: true }>;
  bundler: BundlerClient;
  paymaster: PaymasterSigner;
  monitor: BundlerMonitor;
};

let status: MemberAccountsStatus = { state: "off", reason: "not started" };
let infra: MemberAccountsInfra | null = null;
const balances = {
  executorBalance: null as string | null,
  paymasterDeposit: null as string | null,
  lowExecutorBalance: null as boolean | null,
  lowPaymasterDeposit: null as boolean | null,
};

export function getMemberAccountsStatus(): MemberAccountsStatus {
  if (status.state === "on" && infra) {
    return { state: "on", bundler: infra.monitor.status(), ...balances };
  }
  return status;
}

/** Null when the infrastructure is off (missing configuration). */
export function getMemberAccountsInfra(): MemberAccountsInfra | null {
  return infra;
}

/** Test hook: reset the module state. */
export function resetMemberAccountsForTests(): void {
  status = { state: "off", reason: "not started" };
  infra = null;
}

const entryPointAbi = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
]);

export type MemberAccountsHandle = { stop(): void };

export function startMemberAccountsInfra(
  env: NodeJS.ProcessEnv = process.env,
  log: Pick<Console, "info" | "warn"> = console,
): MemberAccountsHandle | null {
  const config = loadMemberAccountsConfig(env);
  if (!config.enabled) {
    status = { state: "off", reason: config.reason };
    return null;
  }
  const bundler = createBundlerClient({ url: config.bundlerUrl });
  const paymaster = createPaymasterSigner({
    privateKey: config.paymasterSignerKey,
    paymasterAddress: config.paymasterAddress,
    chainId: config.chainId,
  });
  const monitor = createBundlerMonitor({
    bundler,
    chainId: config.chainId,
    stuckAfterMs: config.stuckAfterMs,
    onLost: (hash) => log.warn(`member-accounts: user operation ${hash} lost (no receipt)`),
  });
  infra = { config, bundler, paymaster, monitor };
  status = { state: "on", bundler: monitor.status(), ...balances };

  const chain = createPublicClient({
    chain: intuitionTestnet,
    transport: http(config.rpcUrl ?? undefined),
  });
  const readBalances = async (executor: Address | null) => {
    try {
      const deposit = await chain.readContract({
        address: ENTRY_POINT_V07,
        abi: entryPointAbi,
        functionName: "balanceOf",
        args: [config.paymasterAddress],
      });
      balances.paymasterDeposit = formatEther(deposit);
      balances.lowPaymasterDeposit = deposit < LOW_PAYMASTER_DEPOSIT;
      if (executor) {
        const balance = await chain.getBalance({ address: executor });
        balances.executorBalance = formatEther(balance);
        balances.lowExecutorBalance = balance < LOW_EXECUTOR_BALANCE;
      }
    } catch (error) {
      log.warn(`member-accounts: balance read failed: ${(error as Error).message}`);
    }
  };

  let stopped = false;
  const check = async () => {
    const result = await monitor.check();
    if (result.state === "stuck" || result.state === "unreachable") {
      log.warn(`member-accounts: bundler ${result.state}, ${result.pending} pending`);
    }
  };
  void check();
  void readBalances(config.executorAddress);
  const checkTimer = setInterval(() => {
    if (!stopped) void check();
  }, config.pollMs);
  const balanceTimer = setInterval(() => {
    if (!stopped) void readBalances(config.executorAddress);
  }, BALANCE_REFRESH_MS);
  log.info(
    `member-accounts: on (paymaster ${config.paymasterAddress}, signer ${paymaster.signerAddress})`,
  );
  return {
    stop() {
      stopped = true;
      clearInterval(checkTimer);
      clearInterval(balanceTimer);
    },
  };
}
