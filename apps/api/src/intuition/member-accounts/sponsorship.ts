/**
 * Paymaster policy (ADR 0011 §4): All-Aboard signs sponsorship only for an
 * operation whose every call matches a Postgres row of this member. Target is
 * the MultiVault, function is `deposit` or `redeem`, term, curve and amount
 * match the row, the receiver is the sender. Anything else is refused, so the
 * paymaster cannot be drained by arbitrary calls.
 *
 * The API builds operations from those rows itself; this check runs anyway,
 * right before signing, so a bug in the builder cannot turn into a sponsored
 * call nobody asked for.
 */
import {
  decodeKernelExecute,
  decodeMultiVaultCall,
  KERNEL_V3_3,
  type SponsoredUserOperation,
} from "@allaboard/blockchain";
import { getAddress, isAddressEqual, type Address, type Hex } from "viem";
import type { PaymasterSigner } from "./paymaster-signer.js";

/** What the policy needs from a `member_attestations` row. */
export type SponsorableRow = {
  id: string;
  action: string;
  status: string;
  termId: string;
  curveId: number;
  assetsWei: string | null;
  accountId: string | null;
};

export type SponsorshipContext = {
  /** The member's account in Postgres: the only allowed sender. */
  account: { id: string; address: string };
  multiVaultAddress: Address;
  /** Rows the operation must carry, in call order. */
  rows: SponsorableRow[];
  /** Shares each redeem row withdraws (read from the MultiVault when built). */
  redeemShares: Map<string, bigint>;
  /**
   * Removing a device (#214): instead of rows, exactly one self-call to
   * `uninstallValidation` with this call data (built from the stored key).
   */
  revokeCallData?: Hex;
};

export class SponsorshipRefused extends Error {
  constructor(readonly reason: string) {
    super(`Sponsorship refused: ${reason}`);
    this.name = "SponsorshipRefused";
  }
}

/** Throws {@link SponsorshipRefused} unless the operation matches the rows exactly. */
export function assertSponsorable(
  userOperation: Pick<SponsoredUserOperation, "sender" | "callData" | "factory" | "factoryData">,
  context: SponsorshipContext,
): void {
  const refuse = (reason: string): never => {
    throw new SponsorshipRefused(reason);
  };
  if (!isAddressEqual(userOperation.sender, getAddress(context.account.address))) {
    refuse("sender is not the member's account");
  }
  if (userOperation.factory && !isAddressEqual(userOperation.factory, KERNEL_V3_3.factory)) {
    refuse("unknown account factory");
  }
  let calls;
  try {
    calls = decodeKernelExecute(userOperation.callData);
  } catch {
    return refuse("call data is not Kernel.execute");
  }

  if (context.revokeCallData) {
    const [call] = calls;
    if (
      calls.length !== 1 ||
      context.rows.length !== 0 ||
      !isAddressEqual(call!.to, userOperation.sender) ||
      (call!.value ?? 0n) !== 0n ||
      (call!.data ?? "0x").toLowerCase() !== context.revokeCallData.toLowerCase()
    ) {
      refuse("not the uninstall call of this device");
    }
    return;
  }
  if (context.rows.length === 0) refuse("no row to sign");
  if (calls.length !== context.rows.length) refuse("calls and rows differ in number");

  calls.forEach((call, index) => {
    const row = context.rows[index]!;
    if (row.status !== "pending") refuse(`row ${row.id} is ${row.status}`);
    if (row.accountId && row.accountId !== context.account.id) {
      refuse(`row ${row.id} belongs to another account`);
    }
    if (!isAddressEqual(call.to, context.multiVaultAddress)) refuse("target is not the MultiVault");

    let decoded;
    try {
      decoded = decodeMultiVaultCall(call.data ?? "0x");
    } catch {
      return refuse("function is not deposit or redeem");
    }
    if (decoded.functionName !== row.action) refuse(`row ${row.id} expects ${row.action}`);
    if (!isAddressEqual(decoded.receiver, userOperation.sender)) refuse("receiver is not the sender");
    if (decoded.termId.toLowerCase() !== row.termId.toLowerCase()) refuse(`term differs for row ${row.id}`);
    if (decoded.curveId !== BigInt(row.curveId)) refuse(`curve differs for row ${row.id}`);

    if (decoded.functionName === "deposit") {
      if (row.assetsWei === null || (call.value ?? 0n) !== BigInt(row.assetsWei)) {
        refuse(`deposit amount differs for row ${row.id}`);
      }
    } else {
      if ((call.value ?? 0n) !== 0n) refuse("redeem sends value");
      const shares = context.redeemShares.get(row.id);
      if (shares === undefined || decoded.shares !== shares || shares === 0n) {
        refuse(`redeem shares differ for row ${row.id}`);
      }
    }
  });
}

/** Policy check, then the paymaster signature (`paymasterData`). */
export async function sponsorUserOperation(
  paymaster: PaymasterSigner,
  userOperation: Omit<SponsoredUserOperation, "paymaster">,
  context: SponsorshipContext,
  options?: { nowSeconds?: number },
): Promise<Hex> {
  assertSponsorable(userOperation, context);
  return paymaster.sign(userOperation, options);
}
