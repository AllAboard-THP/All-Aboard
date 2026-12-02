import { createHash, generateKeyPairSync, randomUUID, sign, type KeyObject } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  certificationTerms,
  decodeKernelExecute,
  decodeMultiVaultCall,
  encodeKernelExecute,
  KERNEL_V3_3,
  memberUserOperationHash,
  multiVaultDepositCall,
  multiVaultRedeemCall,
  verifyingPaymasterDigest,
  verifyingPaymasterHash,
} from "@allaboard/blockchain";
import type {
  MemberSigningAssertion,
  MemberSigningSummary,
  PrepareMemberOperationResponse,
} from "@allaboard/types";
import { isoCBOR } from "@simplewebauthn/server/helpers";
import {
  decodeAbiParameters,
  getAddress,
  parseEther,
  recoverAddress,
  slice,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey } from "viem/accounts";
import type { UserOperation } from "viem/account-abstraction";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../app";
import { insertPasskey } from "../../auth/passkey/credentials";
import { defaultSeedSkills, seedSkills, seedUsers } from "../../db/seed";
import {
  helpRequests,
  memberAccounts,
  memberAttestations,
  memberUserOperations,
  responses,
  skills,
  users,
} from "../../db/schema";
import type { MemberSigningDepsFactory } from "../../routes/member-accounts";
import { ensureMigrated } from "../../test/ensure-migrated.js";
import { createPaymasterSigner } from "./paymaster-signer";
import type { MemberSigningChain } from "./signing";
import { trackMemberOperations } from "./signing";
import { assertSponsorable, SponsorshipRefused, type SponsorableRow } from "./sponsorship";

const MULTIVAULT = getAddress("0x2Ece8D4dEdcB9918A398528f3fa4688b1d2CAB91");
const ACCOUNT = getAddress("0x3824dF106BF8364a074153869A1B0413625BF074");
const TERM = `0x${"7f".repeat(32)}` as Hex;
const OTHER_TERM = `0x${"6e".repeat(32)}` as Hex;
const DEPOSIT = parseEther("0.01");

describe("paymaster policy (ADR 0011 §4)", () => {
  const account = { id: randomUUID(), address: ACCOUNT };
  const position = { multiVault: MULTIVAULT, receiver: ACCOUNT, termId: TERM };
  const depositRow: SponsorableRow = {
    id: randomUUID(),
    action: "deposit",
    status: "pending",
    termId: TERM,
    curveId: 1,
    assetsWei: DEPOSIT.toString(),
    accountId: null,
  };
  const redeemRow: SponsorableRow = {
    id: randomUUID(),
    action: "redeem",
    status: "pending",
    termId: TERM,
    curveId: 1,
    assetsWei: null,
    accountId: account.id,
  };
  const context = (rows: SponsorableRow[], shares = new Map<string, bigint>()) => ({
    account,
    multiVaultAddress: MULTIVAULT,
    rows,
    redeemShares: shares,
  });
  const op = (calls: Parameters<typeof encodeKernelExecute>[0], sender: Address = ACCOUNT) => ({
    sender,
    callData: encodeKernelExecute(calls),
  });
  const refused = (fn: () => void) => expect(fn).toThrow(SponsorshipRefused);

  it("sponsors a deposit and a redeem that match their rows", () => {
    const shares = new Map([[redeemRow.id, 42n]]);
    expect(() =>
      assertSponsorable(
        op([multiVaultDepositCall(position, DEPOSIT), multiVaultRedeemCall(position, 42n)]),
        context([depositRow, redeemRow], shares),
      ),
    ).not.toThrow();
  });

  it("refuses an operation that matches no row", () => {
    // No row at all.
    refused(() => assertSponsorable(op([multiVaultDepositCall(position, DEPOSIT)]), context([])));
    // Another term, another amount, another curve.
    refused(() =>
      assertSponsorable(
        op([multiVaultDepositCall({ ...position, termId: OTHER_TERM }, DEPOSIT)]),
        context([depositRow]),
      ),
    );
    refused(() =>
      assertSponsorable(op([multiVaultDepositCall(position, DEPOSIT * 2n)]), context([depositRow])),
    );
    refused(() =>
      assertSponsorable(
        op([multiVaultDepositCall({ ...position, curveId: 2n }, DEPOSIT)]),
        context([depositRow]),
      ),
    );
    // A redeem where the row says deposit.
    refused(() =>
      assertSponsorable(
        op([multiVaultRedeemCall(position, 1n)]),
        context([depositRow], new Map([[depositRow.id, 1n]])),
      ),
    );
    // An extra call riding along.
    refused(() =>
      assertSponsorable(
        op([multiVaultDepositCall(position, DEPOSIT), multiVaultDepositCall(position, DEPOSIT)]),
        context([depositRow]),
      ),
    );
  });

  it("refuses arbitrary calls, other receivers and other senders", () => {
    // Plain transfer out of the account.
    refused(() =>
      assertSponsorable(op([{ to: ACCOUNT, value: DEPOSIT, data: "0x" }]), context([depositRow])),
    );
    // Right function on another contract.
    refused(() =>
      assertSponsorable(
        op([multiVaultDepositCall({ ...position, multiVault: ACCOUNT }, DEPOSIT)]),
        context([depositRow]),
      ),
    );
    // Shares sent to someone else.
    refused(() =>
      assertSponsorable(
        op([multiVaultRedeemCall({ ...position, receiver: MULTIVAULT }, 42n)]),
        context([redeemRow], new Map([[redeemRow.id, 42n]])),
      ),
    );
    // Another member's account as sender.
    refused(() =>
      assertSponsorable(
        op([multiVaultDepositCall({ ...position, receiver: MULTIVAULT }, DEPOSIT)], MULTIVAULT),
        context([depositRow]),
      ),
    );
    // Raw bytes that are not Kernel.execute.
    refused(() =>
      assertSponsorable({ sender: ACCOUNT, callData: "0xdeadbeef" }, context([depositRow])),
    );
  });

  it("refuses rows that are no longer pending or belong to another account", () => {
    refused(() =>
      assertSponsorable(
        op([multiVaultDepositCall(position, DEPOSIT)]),
        context([{ ...depositRow, status: "cancelled" }]),
      ),
    );
    refused(() =>
      assertSponsorable(
        op([multiVaultRedeemCall(position, 42n)]),
        context([{ ...redeemRow, accountId: randomUUID() }], new Map([[redeemRow.id, 42n]])),
      ),
    );
    refused(() =>
      assertSponsorable(
        op([multiVaultRedeemCall(position, 41n)]),
        context([redeemRow], new Map([[redeemRow.id, 42n]])),
      ),
    );
  });
});

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

const ORIGIN = "http://localhost:3000";
const RP_ID = "localhost";
const PROFILE_ORIGIN = "https://dev.allaboard.fr";
const CHAIN_ID = 13579;

/** A P-256 passkey simulated in Node: signs assertions the way a browser does. */
function simulatedPasskey() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const cose = isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, new Uint8Array(Buffer.from(jwk.x!, "base64url"))],
      [-3, new Uint8Array(Buffer.from(jwk.y!, "base64url"))],
    ]),
  );
  const credentialId = Buffer.from(randomUUID().replaceAll("-", ""), "hex").toString("base64url");
  return { cose, credentialId, privateKey };
}

function assertionFor(
  passkey: { credentialId: string; privateKey: KeyObject },
  challenge: string,
): MemberSigningAssertion {
  const rpIdHash = createHash("sha256").update(RP_ID).digest();
  // UP + UV, counter 0 (synced passkeys report 0).
  const authenticatorData = Buffer.concat([rpIdHash, Buffer.from([0x05]), Buffer.alloc(4)]);
  const clientDataJSON = Buffer.from(
    JSON.stringify({ type: "webauthn.get", challenge, origin: ORIGIN, crossOrigin: false }),
  );
  const signature = sign(
    "sha256",
    Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJSON).digest()]),
    passkey.privateKey,
  );
  return {
    id: passkey.credentialId,
    rawId: passkey.credentialId,
    type: "public-key",
    response: {
      authenticatorData: authenticatorData.toString("base64url"),
      clientDataJSON: clientDataJSON.toString("base64url"),
      signature: signature.toString("base64url"),
    },
    clientExtensionResults: {},
  };
}

/** In-memory chain and Alto: terms, shares, balances, and the operations sent. */
function fakeInfra() {
  const terms = new Set<string>();
  const shares = new Map<string, bigint>();
  const deployed = new Set<string>();
  const sent: UserOperation<"0.7">[] = [];
  const receipts = new Map<string, boolean>();
  const state = { balance: parseEther("0.2"), rejectNext: false };
  const chain: MemberSigningChain = {
    getNonce: async () => BigInt(sent.length),
    isDeployed: async (address) => deployed.has(address),
    isTermCreated: async (termId) => terms.has(termId.toLowerCase()),
    getShares: async (account, termId) => shares.get(`${account}:${termId.toLowerCase()}`) ?? 0n,
    balanceOf: async () => state.balance,
  };
  const bundler = {
    estimateUserOperationGas: async () => ({
      preVerificationGas: 60_000n,
      verificationGasLimit: 300_000n,
      callGasLimit: 200_000n,
    }),
    getUserOperationGasPrice: async () => ({
      maxFeePerGas: 120_000_000n,
      maxPriorityFeePerGas: 600_000n,
    }),
    async sendUserOperation(userOperation: UserOperation<"0.7">) {
      if (state.rejectNext) {
        state.rejectNext = false;
        throw new Error("AA23 reverted");
      }
      sent.push(userOperation);
      return memberUserOperationHash(userOperation, CHAIN_ID);
    },
    async getUserOperationReceipt(hash: Hex) {
      if (!receipts.has(hash)) return null;
      return {
        success: receipts.get(hash)!,
        transactionHash: `0x${"ab".repeat(32)}` as Hex,
        actualGasUsed: 400_000n,
        actualGasCost: 40_000_000_000_000n,
      };
    },
  };
  /** Mines every sent operation: deposits create shares, redeems remove them. */
  function mine(success = true) {
    for (const op of sent) {
      const hash = memberUserOperationHash(op, CHAIN_ID);
      if (receipts.has(hash)) continue;
      receipts.set(hash, success);
      if (!success) continue;
      deployed.add(op.sender);
      for (const call of decodeKernelExecute(op.callData)) {
        const decoded = decodeMultiVaultCall(call.data!);
        const key = `${op.sender}:${decoded.termId.toLowerCase()}`;
        shares.set(key, decoded.functionName === "deposit" ? (call.value ?? 0n) - 1n : 0n);
      }
    }
  }
  return { chain, bundler, terms, shares, sent, receipts, state, mine };
}

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "member signing flow (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let skillIds: string[] = [];
    const run = randomUUID().slice(0, 8);
    const infra = fakeInfra();
    const paymasterKey = generatePrivateKey();
    const paymaster = createPaymasterSigner({
      privateKey: paymasterKey,
      paymasterAddress: "0x933b93eb9eae81dea4330195e5b007a786bc34fc",
      chainId: CHAIN_ID,
    });
    const signingDeps: MemberSigningDepsFactory = () => ({
      chain: infra.chain,
      bundler: infra.bundler,
      paymaster,
      chainId: CHAIN_ID,
      multiVaultAddress: MULTIVAULT,
      rpId: RP_ID,
      origins: [ORIGIN],
    });
    const savedEnv = { ...process.env };

    async function createUser(name: string) {
      const email = `signing-${name}-${run}@test.local`;
      await seedUsers(db, [
        { email, role: "student", password: seedPassword, fullName: `${name} ${run}` },
      ]);
      const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
      return row!.id;
    }

    /** `helper` answered a request of `author`: `author` may +1 `helper`. */
    async function recordHelp(author: string, helper: string) {
      const [request] = await db
        .insert(helpRequests)
        .values({ title: `Help ${randomUUID()}`, authorId: author })
        .returning({ id: helpRequests.id });
      await db.insert(responses).values({ helpRequestId: request!.id, body: "Here", authorId: helper });
    }

    const auth = (userId: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}` });

    async function giveCertification(attester: string, recipient: string, skillId: string) {
      const res = await app.inject({
        method: "POST",
        url: `/users/${recipient}/certifications`,
        headers: auth(attester),
        payload: { skillId },
      });
      expect(res.statusCode).toBe(201);
      return (JSON.parse(res.payload) as { item: { id: string } }).item.id;
    }

    async function withdraw(attester: string, recipient: string, certificationId: string) {
      const res = await app.inject({
        method: "DELETE",
        url: `/users/${recipient}/certifications/${certificationId}`,
        headers: auth(attester),
      });
      expect(res.statusCode).toBe(204);
    }

    async function prepare(userId: string) {
      const res = await app.inject({ method: "POST", url: "/me/member-signing/prepare", headers: auth(userId) });
      expect(res.statusCode).toBe(200);
      return JSON.parse(res.payload) as PrepareMemberOperationResponse;
    }

    function submit(userId: string, operationId: string, assertion: MemberSigningAssertion) {
      return app.inject({
        method: "POST",
        url: `/me/member-signing/operations/${operationId}/submit`,
        headers: auth(userId),
        payload: assertion,
      });
    }

    async function summary(userId: string) {
      const res = await app.inject({ method: "GET", url: "/me/member-signing", headers: auth(userId) });
      return JSON.parse(res.payload) as MemberSigningSummary;
    }

    async function rowsOf(userId: string) {
      return db.select().from(memberAttestations).where(eq(memberAttestations.userId, userId));
    }

    /** An attester with a passkey and one recipient per +1 they will give. */
    async function attesterWithPasskey(name: string, recipients: number) {
      const attester = await createUser(name);
      const passkey = simulatedPasskey();
      await insertPasskey(db, {
        userId: attester,
        credentialId: passkey.credentialId,
        publicKey: passkey.cose,
        counter: 0,
        deviceType: "multiDevice",
        backedUp: true,
      });
      const others: string[] = [];
      for (let i = 0; i < recipients; i += 1) {
        const recipient = await createUser(`${name}-to-${i}`);
        await recordHelp(attester, recipient);
        others.push(recipient);
      }
      return { attester, passkey, recipients: others };
    }

    beforeAll(async () => {
      process.env.AA_BUNDLER_URL = "http://alto.test";
      process.env.AA_PAYMASTER_ADDRESS = paymaster.paymasterAddress;
      process.env.AA_PAYMASTER_SIGNER_PRIVATE_KEY = paymasterKey;
      process.env.INTUITION_PROFILE_ORIGIN = PROFILE_ORIGIN;
      delete process.env.INTUITION_NETWORK_ID;
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      await seedSkills(db, defaultSeedSkills());
      skillIds = (await db.select({ id: skills.id }).from(skills).where(eq(skills.active, true))).map(
        (row) => row.id,
      );
      app = await buildApp({ pool, evaluateModeration: async () => false, memberSigning: signingDeps });
    });

    afterAll(async () => {
      process.env = savedEnv;
      await app.close();
      await pool.end();
    });

    it("signs several +1s in one sponsored operation, then tracks the receipt", async () => {
      const { attester, passkey, recipients } = await attesterWithPasskey("batch", 3);
      const ids = [];
      for (const recipient of recipients) ids.push(await giveCertification(attester, recipient, skillIds[0]!));

      // Counted in the app, not signed yet.
      expect(await summary(attester)).toMatchObject({ enabled: true, pending: 3, confirmed: 0 });
      const rows = await rowsOf(attester);
      expect(rows.map((row) => row.action)).toEqual(["deposit", "deposit", "deposit"]);

      // The operator has not created the terms yet: nothing to sign.
      expect(await prepare(attester)).toEqual({ status: "nothing_to_sign", pending: 3 });

      const [skill] = await db.select().from(skills).where(eq(skills.id, skillIds[0]!));
      const termIds = recipients.map(
        (recipient) =>
          certificationTerms({
            profileOrigin: PROFILE_ORIGIN,
            recipientId: recipient,
            attesterId: attester,
            skillLabel: skill!.label,
          }).attestation.id,
      );
      expect(rows.map((row) => row.termId).sort()).toEqual([...termIds].sort());
      for (const termId of termIds) infra.terms.add(termId.toLowerCase());

      const prepared = await prepare(attester);
      expect(prepared.status).toBe("ready");
      if (prepared.status !== "ready") return;
      expect(prepared.operation.count).toBe(3);
      expect(prepared.webauthn).toEqual({
        rpId: RP_ID,
        allowCredentials: [{ id: passkey.credentialId }],
        userVerification: "required",
      });
      // Prepared ahead of the click: asking again returns the same operation.
      const again = await prepare(attester);
      expect(again.status === "ready" && again.operation.id).toBe(prepared.operation.id);

      const res = await submit(attester, prepared.operation.id, assertionFor(passkey, prepared.operation.challenge));
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload)).toEqual({
        status: "submitted",
        userOpHash: prepared.operation.userOpHash,
        count: 3,
      });

      const sent = infra.sent.at(-1)!;
      expect(memberUserOperationHash(sent, CHAIN_ID)).toBe(prepared.operation.userOpHash);
      // First operation: deploys the account through the Kernel factory.
      expect(sent.factory).toBe(KERNEL_V3_3.factory);
      const calls = decodeKernelExecute(sent.callData);
      expect(calls).toHaveLength(3);
      for (const call of calls) {
        expect(call.to).toBe(MULTIVAULT);
        expect(call.value).toBe(DEPOSIT);
        expect(decodeMultiVaultCall(call.data!).receiver).toBe(sent.sender);
      }
      // The paymaster signed this exact operation.
      const validUntil = Number(BigInt(slice(sent.paymasterData!, 0, 32)));
      const signer = await recoverAddress({
        hash: verifyingPaymasterDigest(
          verifyingPaymasterHash(
            {
              ...sent,
              paymaster: sent.paymaster!,
              paymasterVerificationGasLimit: sent.paymasterVerificationGasLimit!,
              paymasterPostOpGasLimit: sent.paymasterPostOpGasLimit!,
            },
            CHAIN_ID,
            validUntil,
            0,
          ),
        ),
        signature: slice(sent.paymasterData!, 64),
      });
      expect(signer).toBe(paymaster.signerAddress);
      // The passkey signature carries the browser's client data, checked via RIP-7212.
      const [, clientDataJSON, , , , usePrecompiled] = decodeAbiParameters(
        [
          { type: "bytes" },
          { type: "string" },
          { type: "uint256" },
          { type: "uint256" },
          { type: "uint256" },
          { type: "bool" },
        ],
        sent.signature,
      );
      expect(JSON.parse(clientDataJSON).challenge).toBe(prepared.operation.challenge);
      expect(usePrecompiled).toBe(true);

      expect(await summary(attester)).toMatchObject({ pending: 0, submitted: 3 });
      infra.mine();
      await trackMemberOperations(db, infra.bundler);

      expect(await summary(attester)).toMatchObject({ pending: 0, submitted: 0, confirmed: 3 });
      const [op] = await db
        .select()
        .from(memberUserOperations)
        .where(eq(memberUserOperations.id, prepared.operation.id));
      expect(op).toMatchObject({
        status: "confirmed",
        signerAddress: sent.sender,
        txHash: `0x${"ab".repeat(32)}`,
      });
      expect(op!.signedAt).toBeInstanceOf(Date);
      expect(op!.publishedAt).toBeInstanceOf(Date);
      const [account] = await db.select().from(memberAccounts).where(eq(memberAccounts.address, sent.sender));
      expect(account!.deployedAt).toBeInstanceOf(Date);
    });

    it("redeems a signed +1 when it is withdrawn, and cancels an unsigned one", async () => {
      const { attester, passkey, recipients } = await attesterWithPasskey("redeem", 2);
      const signedId = await giveCertification(attester, recipients[0]!, skillIds[0]!);
      const [row] = await rowsOf(attester);
      infra.terms.add(row!.termId.toLowerCase());

      const prepared = await prepare(attester);
      if (prepared.status !== "ready") throw new Error(prepared.status);
      expect((await submit(attester, prepared.operation.id, assertionFor(passkey, prepared.operation.challenge))).statusCode).toBe(200);
      infra.mine();
      await trackMemberOperations(db, infra.bundler);

      // Unsigned +1 withdrawn: its deposit is cancelled, nothing to redeem.
      const unsignedId = await giveCertification(attester, recipients[1]!, skillIds[0]!);
      await withdraw(attester, recipients[1]!, unsignedId);
      // Signed +1 withdrawn: a redeem on the account that holds the position.
      await withdraw(attester, recipients[0]!, signedId);

      const rows = await rowsOf(attester);
      const unsigned = rows.filter((r) => r.sourceId === unsignedId);
      expect(unsigned.map((r) => [r.action, r.status])).toEqual([["deposit", "cancelled"]]);
      const redeem = rows.find((r) => r.sourceId === signedId && r.action === "redeem");
      expect(redeem).toMatchObject({ status: "pending", accountId: rows.find((r) => r.sourceId === signedId && r.action === "deposit")!.accountId });

      const next = await prepare(attester);
      if (next.status !== "ready") throw new Error(next.status);
      expect(next.operation.count).toBe(1);
      expect((await submit(attester, next.operation.id, assertionFor(passkey, next.operation.challenge))).statusCode).toBe(200);
      const sent = infra.sent.at(-1)!;
      // The account is deployed now: no factory.
      expect(sent.factory).toBeUndefined();
      const [call] = decodeKernelExecute(sent.callData);
      const decoded = decodeMultiVaultCall(call!.data!);
      expect(decoded).toMatchObject({ functionName: "redeem", receiver: sent.sender, shares: DEPOSIT - 1n });
      expect(call!.value).toBe(0n);
    });

    it("keeps rows 'not signed yet' when the prompt is cancelled, or the +1 is withdrawn meanwhile", async () => {
      const { attester, passkey, recipients } = await attesterWithPasskey("cancel", 1);
      const id = await giveCertification(attester, recipients[0]!, skillIds[0]!);
      const [row] = await rowsOf(attester);
      infra.terms.add(row!.termId.toLowerCase());

      // Prepared, prompt cancelled in the browser: nothing posted.
      const prepared = await prepare(attester);
      if (prepared.status !== "ready") throw new Error(prepared.status);
      expect(await summary(attester)).toMatchObject({ pending: 1, submitted: 0 });

      // Withdrawn before the member signs: the prepared operation is stale.
      await withdraw(attester, recipients[0]!, id);
      const stale = await submit(attester, prepared.operation.id, assertionFor(passkey, prepared.operation.challenge));
      expect(stale.statusCode).toBe(409);
      expect(JSON.parse(stale.payload)).toEqual({ error: "operation_stale" });
      expect((await rowsOf(attester)).map((r) => r.status)).toEqual(["cancelled"]);
    });

    it("refuses another passkey, a forged signature and a replayed operation", async () => {
      const { attester, passkey, recipients } = await attesterWithPasskey("forged", 1);
      await giveCertification(attester, recipients[0]!, skillIds[0]!);
      const [row] = await rowsOf(attester);
      infra.terms.add(row!.termId.toLowerCase());
      const prepared = await prepare(attester);
      if (prepared.status !== "ready") throw new Error(prepared.status);

      const stranger = simulatedPasskey();
      const wrong = await submit(attester, prepared.operation.id, {
        ...assertionFor(stranger, prepared.operation.challenge),
      });
      expect(JSON.parse(wrong.payload)).toEqual({ error: "wrong_passkey" });

      // Right credential id, signed by another key.
      const forged = await submit(attester, prepared.operation.id, {
        ...assertionFor({ ...stranger, credentialId: passkey.credentialId }, prepared.operation.challenge),
      });
      expect(forged.statusCode).toBe(400);
      expect(JSON.parse(forged.payload)).toEqual({ error: "verification_failed" });

      // Signed another challenge.
      const otherChallenge = await submit(attester, prepared.operation.id, assertionFor(passkey, "AAAA"));
      expect(JSON.parse(otherChallenge.payload)).toEqual({ error: "verification_failed" });

      // Another member cannot submit it.
      const other = await createUser("forged-other");
      const foreign = await submit(other, prepared.operation.id, assertionFor(passkey, prepared.operation.challenge));
      expect(foreign.statusCode).toBe(404);

      const ok = await submit(attester, prepared.operation.id, assertionFor(passkey, prepared.operation.challenge));
      expect(ok.statusCode).toBe(200);
      const replay = await submit(attester, prepared.operation.id, assertionFor(passkey, prepared.operation.challenge));
      expect(replay.statusCode).toBe(409);
      expect(JSON.parse(replay.payload)).toEqual({ error: "operation_not_pending" });
    });

    it("puts rows back to 'not signed yet' when the bundler refuses or the operation is lost", async () => {
      const { attester, passkey, recipients } = await attesterWithPasskey("bundler", 1);
      await giveCertification(attester, recipients[0]!, skillIds[0]!);
      const [row] = await rowsOf(attester);
      infra.terms.add(row!.termId.toLowerCase());

      const first = await prepare(attester);
      if (first.status !== "ready") throw new Error(first.status);
      infra.state.rejectNext = true;
      const refusedRes = await submit(attester, first.operation.id, assertionFor(passkey, first.operation.challenge));
      expect(refusedRes.statusCode).toBe(502);
      expect(JSON.parse(refusedRes.payload)).toEqual({ error: "bundler_rejected" });
      expect((await rowsOf(attester)).map((r) => [r.status, r.accountId])).toEqual([["pending", null]]);

      const second = await prepare(attester);
      if (second.status !== "ready") throw new Error(second.status);
      // Rebuilt at once: same nonce and window, so the refused operation is revived.
      expect(second.operation.userOpHash).toBe(first.operation.userOpHash);
      expect((await submit(attester, second.operation.id, assertionFor(passkey, second.operation.challenge))).statusCode).toBe(200);

      // No receipt, sponsorship long gone: lost, back to pending.
      const later = new Date(Date.now() + 60 * 60 * 1000);
      const result = await trackMemberOperations(db, { getUserOperationReceipt: async () => null }, { now: () => later });
      expect(result.lost).toBeGreaterThanOrEqual(1);
      expect((await rowsOf(attester)).map((r) => r.status)).toEqual(["pending"]);
      const [op] = await db
        .select()
        .from(memberUserOperations)
        .where(and(eq(memberUserOperations.id, second.operation.id)));
      expect(op!.status).toBe("failed");
    });

    it("skips deposits the sponsored balance cannot cover, and needs a passkey first", async () => {
      const { attester, recipients } = await attesterWithPasskey("broke", 1);
      await giveCertification(attester, recipients[0]!, skillIds[0]!);
      const [row] = await rowsOf(attester);
      infra.terms.add(row!.termId.toLowerCase());
      infra.state.balance = DEPOSIT - 1n;
      try {
        expect(await prepare(attester)).toEqual({ status: "nothing_to_sign", pending: 1 });
      } finally {
        infra.state.balance = parseEther("0.2");
      }

      const noPasskey = await createUser("nopasskey");
      expect(await prepare(noPasskey)).toEqual({ status: "needs_passkey", pending: 0 });
    });
  },
);
