/** Minimal JSON-RPC client for the self-hosted Alto bundler (EntryPoint v0.7). */
import { ENTRY_POINT_V07 } from "@allaboard/blockchain";
import type { Hex } from "viem";
import {
  formatUserOperationRequest,
  type UserOperation,
} from "viem/account-abstraction";

export type UserOperationReceiptSummary = {
  success: boolean;
  transactionHash: Hex;
  actualGasUsed: bigint;
  actualGasCost: bigint;
};

export type UserOperationGasEstimate = {
  preVerificationGas: bigint;
  verificationGasLimit: bigint;
  callGasLimit: bigint;
};

export type UserOperationGasPrice = {
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
};

export type BundlerClient = {
  /** Gas limits for an operation carrying a placeholder signature. */
  estimateUserOperationGas(
    userOperation: UserOperation<"0.7">,
  ): Promise<UserOperationGasEstimate>;
  /** Fees Alto accepts right now (`pimlico_getUserOperationGasPrice`, "standard"). */
  getUserOperationGasPrice(): Promise<UserOperationGasPrice>;
  /** Sends a signed operation; returns its hash. */
  sendUserOperation(userOperation: UserOperation<"0.7">): Promise<Hex>;
  /** Null while the operation is not mined yet. */
  getUserOperationReceipt(hash: Hex): Promise<UserOperationReceiptSummary | null>;
  /** Liveness: the chain id Alto serves. */
  chainId(): Promise<number>;
};

export class BundlerRpcError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
    this.name = "BundlerRpcError";
  }
}

type FetchFn = typeof fetch;

export function createBundlerClient(options: {
  url: string;
  fetchFn?: FetchFn;
  timeoutMs?: number;
}): BundlerClient {
  const fetchFn = options.fetchFn ?? fetch;
  let id = 0;
  async function call<T>(method: string, params: unknown[]): Promise<T> {
    id += 1;
    const res = await fetchFn(options.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }, (_key, value) =>
        typeof value === "bigint" ? `0x${value.toString(16)}` : value,
      ),
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
    if (!res.ok) throw new BundlerRpcError(`${method}: HTTP ${res.status}`);
    const body = (await res.json()) as {
      result?: T;
      error?: { message?: string; code?: number };
    };
    if (body.error) {
      throw new BundlerRpcError(
        `${method}: ${body.error.message ?? "error"}`,
        body.error.code,
      );
    }
    return body.result as T;
  }
  return {
    async estimateUserOperationGas(userOperation) {
      const estimate = await call<{
        preVerificationGas: Hex;
        verificationGasLimit: Hex;
        callGasLimit: Hex;
      }>("eth_estimateUserOperationGas", [
        formatUserOperationRequest(userOperation),
        ENTRY_POINT_V07,
      ]);
      return {
        preVerificationGas: BigInt(estimate.preVerificationGas),
        verificationGasLimit: BigInt(estimate.verificationGasLimit),
        callGasLimit: BigInt(estimate.callGasLimit),
      };
    },
    async getUserOperationGasPrice() {
      const prices = await call<{
        standard: { maxFeePerGas: Hex; maxPriorityFeePerGas: Hex };
      }>("pimlico_getUserOperationGasPrice", []);
      return {
        maxFeePerGas: BigInt(prices.standard.maxFeePerGas),
        maxPriorityFeePerGas: BigInt(prices.standard.maxPriorityFeePerGas),
      };
    },
    sendUserOperation: (userOperation) =>
      call<Hex>("eth_sendUserOperation", [
        formatUserOperationRequest(userOperation),
        ENTRY_POINT_V07,
      ]),
    async getUserOperationReceipt(hash) {
      const receipt = await call<{
        success: boolean;
        actualGasUsed: Hex;
        actualGasCost: Hex;
        receipt: { transactionHash: Hex };
      } | null>("eth_getUserOperationReceipt", [hash]);
      if (!receipt) return null;
      return {
        success: receipt.success,
        transactionHash: receipt.receipt.transactionHash,
        actualGasUsed: BigInt(receipt.actualGasUsed),
        actualGasCost: BigInt(receipt.actualGasCost),
      };
    },
    async chainId() {
      return Number(await call<Hex>("eth_chainId", []));
    },
  };
}
