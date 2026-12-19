import {
  verifyingPaymasterDigest,
  verifyingPaymasterHash,
} from "@allaboard/blockchain";
import { decodeAbiParameters, getAddress, recoverAddress, slice, size, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { createBundlerClient, type BundlerClient } from "./bundler-client.js";
import { createBundlerMonitor, FORGET_AFTER_MS } from "./bundler-monitor.js";
import { loadMemberAccountsConfig } from "./config.js";
import { createPaymasterSigner, SPONSORSHIP_TTL_SECONDS } from "./paymaster-signer.js";

const PAYMASTER = "0xdb9af07546a2428c341076be222183b1eb50ea5d";
const KEY = generatePrivateKey();

const OP = {
  sender: "0xa1C45198aa0BcA7bd41904d33Cfba1d4dB91B3A9",
  nonce: 1n,
  callData: "0xe9ae5c53" as Hex,
  callGasLimit: 100_000n,
  verificationGasLimit: 200_000n,
  preVerificationGas: 60_000n,
  maxFeePerGas: 120_000_000n,
  maxPriorityFeePerGas: 600_000n,
  paymasterVerificationGasLimit: 100_000n,
  paymasterPostOpGasLimit: 0n,
} as const;

describe("member accounts config", () => {
  it("is off without the three required variables", () => {
    expect(loadMemberAccountsConfig({}).enabled).toBe(false);
    expect(
      loadMemberAccountsConfig({ AA_BUNDLER_URL: "http://alto:4337", AA_PAYMASTER_ADDRESS: PAYMASTER })
        .enabled,
    ).toBe(false);
  });

  it("rejects malformed values and other chains", () => {
    const base = {
      AA_BUNDLER_URL: "http://alto:4337",
      AA_PAYMASTER_ADDRESS: PAYMASTER,
      AA_PAYMASTER_SIGNER_PRIVATE_KEY: KEY,
    };
    expect(loadMemberAccountsConfig({ ...base, AA_PAYMASTER_ADDRESS: "0x12" }).enabled).toBe(false);
    expect(loadMemberAccountsConfig({ ...base, AA_PAYMASTER_SIGNER_PRIVATE_KEY: "abc" }).enabled).toBe(false);
    expect(loadMemberAccountsConfig({ ...base, INTUITION_NETWORK_ID: "1155" }).enabled).toBe(false);
    const on = loadMemberAccountsConfig({ ...base, AA_BUNDLER_STUCK_AFTER_MS: "-5" });
    expect(on.enabled).toBe(true);
    if (on.enabled) {
      expect(on.stuckAfterMs).toBe(60_000);
      expect(on.paymasterAddress).toBe(getAddress(PAYMASTER));
    }
  });
});

describe("paymaster signer", () => {
  const signer = createPaymasterSigner({ privateKey: KEY, paymasterAddress: PAYMASTER, chainId: 13579 });

  it("signs the VerifyingPaymaster hash with the configured key", async () => {
    const data = await signer.sign(OP, { nowSeconds: 1_800_000_000 });
    const [validUntil, validAfter] = decodeAbiParameters(
      [{ type: "uint48" }, { type: "uint48" }],
      slice(data, 0, 64),
    );
    expect(validUntil).toBe(1_800_000_000 + SPONSORSHIP_TTL_SECONDS);
    expect(validAfter).toBe(0);
    const hash = verifyingPaymasterHash({ ...OP, paymaster: PAYMASTER }, 13579, validUntil, validAfter);
    const recovered = await recoverAddress({
      hash: verifyingPaymasterDigest(hash),
      signature: slice(data, 64),
    });
    expect(recovered).toBe(privateKeyToAccount(KEY).address);
    expect(signer.signerAddress).toBe(recovered);
  });

  it("stub data has the size of signed data", async () => {
    expect(size(signer.stubData(1_800_000_000))).toBe(size(await signer.sign(OP)));
  });
});

describe("bundler client", () => {
  it("speaks JSON-RPC and maps the receipt", async () => {
    const calls: { method: string; params: unknown[] }[] = [];
    const fetchFn = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { id: number; method: string; params: unknown[] };
      calls.push(body);
      const result =
        body.method === "eth_chainId" ? "0x350b"
        : body.method === "eth_getUserOperationReceipt" ?
          { success: true, actualGasUsed: "0x10", actualGasCost: "0x20", receipt: { transactionHash: "0xab" } }
        : "0xhash";
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }));
    }) as typeof fetch;
    const client = createBundlerClient({ url: "http://alto", fetchFn });
    expect(await client.chainId()).toBe(13579);
    expect(await client.getUserOperationReceipt("0x01")).toEqual({
      success: true,
      transactionHash: "0xab",
      actualGasUsed: 16n,
      actualGasCost: 32n,
    });
    await client.sendUserOperation({ ...OP, signature: "0x" });
    const send = calls.find((c) => c.method === "eth_sendUserOperation")!;
    expect(send.params[1]).toBe("0x0000000071727De22E5E9d8BAf0edAc6f37da032");
    expect((send.params[0] as { nonce: string }).nonce).toBe("0x1");
  });

  it("throws on JSON-RPC errors", async () => {
    const fetchFn = (async () =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "AA23 reverted" } }))) as unknown as typeof fetch;
    const client = createBundlerClient({ url: "http://alto", fetchFn });
    await expect(client.sendUserOperation({ ...OP, signature: "0x" })).rejects.toThrow("AA23 reverted");
  });
});

describe("bundler monitor", () => {
  function fakeBundler(state: { up: boolean; mined: Set<Hex> }): BundlerClient {
    return {
      estimateUserOperationGas: async () => ({
        preVerificationGas: 1n,
        verificationGasLimit: 1n,
        callGasLimit: 1n,
      }),
      getUserOperationGasPrice: async () => ({ maxFeePerGas: 1n, maxPriorityFeePerGas: 1n }),
      sendUserOperation: async () => "0x00",
      chainId: async () => {
        if (!state.up) throw new Error("down");
        return 13579;
      },
      getUserOperationReceipt: async (hash) =>
        state.mined.has(hash) ?
          { success: true, transactionHash: "0xaa", actualGasUsed: 1n, actualGasCost: 1n }
        : null,
    };
  }

  it("is ok while operations are mined in time", async () => {
    let now = 0;
    const state = { up: true, mined: new Set<Hex>() };
    const receipts: Hex[] = [];
    const monitor = createBundlerMonitor({
      bundler: fakeBundler(state),
      chainId: 13579,
      stuckAfterMs: 60_000,
      now: () => now,
      onReceipt: (hash) => receipts.push(hash),
    });
    expect(monitor.status().state).toBe("unknown");
    monitor.track("0x01");
    now = 30_000;
    expect((await monitor.check()).state).toBe("ok");
    state.mined.add("0x01");
    const status = await monitor.check();
    expect(status).toMatchObject({ state: "ok", pending: 0, stuckOpSubmittedAt: null });
    expect(receipts).toEqual(["0x01"]);
  });

  it("reports stuck with the newest stuck send time, then lost", async () => {
    let now = 1_000;
    const lost: Hex[] = [];
    const monitor = createBundlerMonitor({
      bundler: fakeBundler({ up: true, mined: new Set() }),
      chainId: 13579,
      stuckAfterMs: 60_000,
      now: () => now,
      onLost: (hash) => lost.push(hash),
    });
    monitor.track("0x01");
    now = 5_000;
    monitor.track("0x02");
    now = 70_000;
    const stuck = await monitor.check();
    expect(stuck.state).toBe("stuck");
    expect(stuck.stuckOpSubmittedAt).toBe(new Date(5_000).toISOString());
    now = 5_000 + FORGET_AFTER_MS + 1;
    const after = await monitor.check();
    expect(after).toMatchObject({ state: "ok", pending: 0, lost: 2 });
    expect(lost).toEqual(["0x01", "0x02"]);
  });

  it("reports unreachable when Alto does not answer", async () => {
    const monitor = createBundlerMonitor({
      bundler: fakeBundler({ up: false, mined: new Set() }),
      chainId: 13579,
      stuckAfterMs: 60_000,
    });
    expect((await monitor.check()).state).toBe("unreachable");
  });
});
