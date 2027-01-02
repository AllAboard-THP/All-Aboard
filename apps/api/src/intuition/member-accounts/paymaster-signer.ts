/**
 * Signs sponsorship for the verifying paymaster (ADR 0011 §4). Which
 * operations deserve a signature (matching Postgres row) is decided by the
 * caller; this file only produces `paymasterData`.
 */
import {
  encodeVerifyingPaymasterData,
  stubVerifyingPaymasterData,
  verifyingPaymasterHash,
  type SponsoredUserOperation,
} from "@allaboard/blockchain";
import type { Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

/** Sponsorship lifetime: long enough for one bundling round, short enough to replay rarely. */
export const SPONSORSHIP_TTL_SECONDS = 10 * 60;

export type PaymasterSigner = {
  signerAddress: Address;
  paymasterAddress: Address;
  /** `paymasterData` with a placeholder signature, for gas estimation. */
  stubData(nowSeconds?: number): Hex;
  /** Signed `paymasterData` for this exact operation. */
  sign(
    userOperation: Omit<SponsoredUserOperation, "paymaster">,
    options?: { nowSeconds?: number; ttlSeconds?: number },
  ): Promise<Hex>;
};

export function createPaymasterSigner(options: {
  privateKey: Hex;
  paymasterAddress: Address;
  chainId: number;
}): PaymasterSigner {
  const account = privateKeyToAccount(options.privateKey);
  const window = (nowSeconds: number, ttl: number) => ({
    validUntil: nowSeconds + ttl,
    validAfter: 0,
  });
  return {
    signerAddress: account.address,
    paymasterAddress: options.paymasterAddress,
    stubData(nowSeconds = Math.floor(Date.now() / 1000)) {
      return stubVerifyingPaymasterData(
        window(nowSeconds, SPONSORSHIP_TTL_SECONDS).validUntil,
      );
    },
    async sign(userOperation, signOptions = {}) {
      const { validUntil, validAfter } = window(
        signOptions.nowSeconds ?? Math.floor(Date.now() / 1000),
        signOptions.ttlSeconds ?? SPONSORSHIP_TTL_SECONDS,
      );
      const hash = verifyingPaymasterHash(
        { ...userOperation, paymaster: options.paymasterAddress },
        options.chainId,
        validUntil,
        validAfter,
      );
      const signature = await account.signMessage({ message: { raw: hash } });
      return encodeVerifyingPaymasterData({ validUntil, validAfter, signature });
    },
  };
}
