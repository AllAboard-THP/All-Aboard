import { randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  decodeKernelExecute,
  decodeMultiVaultCall,
  resourceTerms,
  encodeKernelExecute,
  memberUserOperationHash,
  sessionKeyDigest,
  sessionKeyEnableHash,
  sessionKeyPermissionId,
  sessionKeyValidatorData,
  uninstallSessionKeyCall,
  webAuthnChallenge,
  projectTerms,
} from "@allaboard/blockchain";
import type {
  CreateMemberSessionKeyResponse,
  ResourceVotesResponse,
  UserCertificationsResponse,
  MemberSessionKeyListResponse,
  PrepareMemberOperationResponse,
  RevokeMemberSessionKeyResponse,
  ProjectResponse,
} from "@allaboard/types";
import {
  decodeAbiParameters,
  getAddress,
  parseEther,
  recoverAddress,
  slice,
  toHex,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { UserOperation } from "viem/account-abstraction";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../app";
import { insertPasskey } from "../../auth/passkey/credentials";
import { defaultSeedSkills, seedSkills, seedUsers } from "../../db/seed";
import {
  certifications,
  helpRequests,
  memberAccounts,
  memberAttestations,
  memberSessionKeys,
  projectContributors,
  projects,
  resources,
  resourceVotes,
  responses,
  skills,
  subjects,
  users,
  webauthnCredentials,
} from "../../db/schema";
import type { MemberSigningDepsFactory } from "../../routes/member-accounts";
import { ensureMigrated } from "../../test/ensure-migrated.js";
import {
  assertionFor,
  CHAIN_ID,
  fakeInfra,
  ORIGIN,
  PROFILE_ORIGIN,
  RP_ID,
  simulatedPasskey,
} from "../../test/member-signing-fakes.js";
import { createPaymasterSigner } from "./paymaster-signer";
import { sessionKeyPolicyOf } from "./session-key-rules";
import { trackMemberOperations } from "./signing";
import { assertSponsorable, SponsorshipRefused } from "./sponsorship";

const MULTIVAULT = getAddress("0x2Ece8D4dEdcB9918A398528f3fa4688b1d2CAB91");
const DEPOSIT = parseEther("0.01");
const QUOTA = 50;

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

/** Mode byte of an operation's nonce key: 0x01 = enable mode. */
function mode(op: UserOperation<"0.7">): Hex {
  return slice(toHex(op.nonce >> 64n, { size: 24 }), 0, 1);
}

describe("paymaster policy for removing a device", () => {
  const account = { id: randomUUID(), address: getAddress("0x3824dF106BF8364a074153869A1B0413625BF074") };
  const policy = {
    account: account.address,
    multiVault: MULTIVAULT,
    sessionKey: privateKeyToAccount(generatePrivateKey()).address,
    depositCap: DEPOSIT,
    validUntil: 1_800_000_000,
    quota: QUOTA,
  };
  const call = uninstallSessionKeyCall(policy);
  const context = {
    account,
    multiVaultAddress: MULTIVAULT,
    rows: [],
    redeemShares: new Map(),
    revokeCallData: call.data,
  };
  it("sponsors only the uninstall of this device", () => {
    const sponsor = (calls: { to: Hex; value: bigint; data: Hex }[]) => () =>
      assertSponsorable({ sender: account.address, callData: encodeKernelExecute(calls) }, context);
    expect(sponsor([call])).not.toThrow();
    // Another device's permission, a value, or an extra call: refused.
    const other = uninstallSessionKeyCall({ ...policy, quota: QUOTA + 1 });
    expect(sponsor([other])).toThrow(SponsorshipRefused);
    expect(sponsor([{ ...call, value: 1n }])).toThrow(SponsorshipRefused);
    expect(sponsor([call, call])).toThrow(SponsorshipRefused);
  });
});

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "device session keys (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let skillId = "";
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
      depositCapWei: DEPOSIT,
      quota: QUOTA,
      rpId: RP_ID,
      origins: [ORIGIN],
    });
    const savedEnv = { ...process.env };

    const auth = (userId: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}` });

    async function createUser(name: string) {
      const email = `session-${name}-${run}@test.local`;
      await seedUsers(db, [
        { email, role: "student", password: seedPassword, fullName: `${name} ${run}` },
      ]);
      const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
      return row!.id;
    }

    /** A member with a passkey, and recipients who helped them (so they may +1). */
    async function member(name: string, recipients: number) {
      const userId = await createUser(name);
      const passkey = simulatedPasskey();
      await insertPasskey(db, {
        userId,
        credentialId: passkey.credentialId,
        publicKey: passkey.cose,
        counter: 0,
        deviceType: "multiDevice",
        backedUp: true,
      });
      const others: string[] = [];
      for (let i = 0; i < recipients; i += 1) {
        const recipient = await createUser(`${name}-to-${i}`);
        const [request] = await db
          .insert(helpRequests)
          .values({ title: `Help ${randomUUID()}`, authorId: userId })
          .returning({ id: helpRequests.id });
        await db.insert(responses).values({ helpRequestId: request!.id, body: "Here", authorId: recipient });
        others.push(recipient);
      }
      return { userId, passkey, recipients: others };
    }

    async function plusOne(attester: string, recipient: string) {
      const res = await app.inject({
        method: "POST",
        url: `/users/${recipient}/certifications`,
        headers: auth(attester),
        payload: { skillId },
      });
      expect(res.statusCode).toBe(201);
      const rows = await db.select().from(memberAttestations).where(eq(memberAttestations.userId, attester));
      for (const row of rows) infra.terms.add(row.termId.toLowerCase());
      return (JSON.parse(res.payload) as { item: { id: string } }).item.id;
    }

    async function post<T>(userId: string, url: string, payload?: unknown) {
      const res = await app.inject({ method: "POST", url, headers: auth(userId), payload: payload as never });
      return { status: res.statusCode, body: JSON.parse(res.payload) as T };
    }

    /** The browser: a fresh secp256k1 key, registered then approved with one passkey prompt. */
    async function approvedDevice(userId: string, passkey: ReturnType<typeof simulatedPasskey>) {
      const device = privateKeyToAccount(generatePrivateKey());
      const created = await post<CreateMemberSessionKeyResponse>(userId, "/me/session-keys", {
        address: device.address,
        label: "Firefox on Linux",
      });
      expect(created.status).toBe(201);
      const approved = await post<{ sessionKey: { status: string; usable: boolean } }>(
        userId,
        `/me/session-keys/${created.body.sessionKey.id}/approve`,
        assertionFor(passkey, created.body.approval.challenge),
      );
      expect(approved.status).toBe(200);
      expect(approved.body.sessionKey).toMatchObject({ status: "approved", usable: true });
      return { device, id: created.body.sessionKey.id, created: created.body };
    }

    /** What the browser does with no prompt: prepare, sign the digest, submit. */
    async function signWithDevice(
      userId: string,
      device: ReturnType<typeof privateKeyToAccount>,
      sessionKeyId: string,
    ) {
      const prepared = await post<PrepareMemberOperationResponse>(userId, "/me/member-signing/prepare", {
        sessionKeyId,
      });
      expect(prepared.status).toBe(200);
      if (prepared.body.status !== "ready" || prepared.body.signer !== "session_key") {
        return { prepared: prepared.body, submitted: null };
      }
      expect(prepared.body.operation.digest).toBe(
        sessionKeyDigest(prepared.body.operation.userOpHash as Hex),
      );
      const signature = await device.sign({ hash: prepared.body.operation.digest as Hex });
      const submitted = await post<{ status: string; count: number }>(
        userId,
        `/me/member-signing/operations/${prepared.body.operation.id}/submit`,
        { signature },
      );
      return { prepared: prepared.body, submitted };
    }

    /** The device's first operation, installing it (enable mode); then mined and tracked. */
    async function installWithDevice(
      userId: string,
      device: ReturnType<typeof privateKeyToAccount>,
      sessionKeyId: string,
    ) {
      const { prepared, submitted } = await signWithDevice(userId, device, sessionKeyId);
      expect(prepared).toMatchObject({ status: "ready", signer: "session_key", sessionKeyId });
      expect(submitted).toMatchObject({ status: 200, body: { status: "submitted" } });
      expect(mode(infra.sent.at(-1)!)).toBe("0x01");
      infra.mine();
      await trackMemberOperations(db, infra.bundler, { userId });
      expect((await keyRow(sessionKeyId)).status).toBe("active");
    }

    async function keyRow(id: string) {
      const [row] = await db.select().from(memberSessionKeys).where(eq(memberSessionKeys.id, id));
      return row!;
    }

    beforeAll(async () => {
      process.env.AA_BUNDLER_URL = "http://alto.test";
      process.env.AA_PAYMASTER_ADDRESS = paymaster.paymasterAddress;
      process.env.AA_PAYMASTER_SIGNER_PRIVATE_KEY = paymasterKey;
      process.env.INTUITION_PROFILE_ORIGIN = PROFILE_ORIGIN;
      process.env.INTUITION_RESOURCE_VOTES_ENABLED = "true";
      delete process.env.INTUITION_NETWORK_ID;
      delete process.env.AA_ATTESTATION_DEPOSIT;
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      await seedSkills(db, defaultSeedSkills());
      const [skill] = await db.select({ id: skills.id }).from(skills).where(eq(skills.active, true)).limit(1);
      skillId = skill!.id;
      app = await buildApp({ pool, evaluateModeration: async () => false, memberSigning: signingDeps });
    });

    afterAll(async () => {
      process.env = savedEnv;
      await app.close();
      await pool.end();
    });

    it("one passkey prompt, then several +1s signed by the device with no prompt", async () => {
      const { userId, passkey, recipients } = await member("flow", 3);
      const { device, id, created } = await approvedDevice(userId, passkey);
      const [account] = await db.select().from(memberAccounts).where(eq(memberAccounts.userId, userId));

      // The policies the passkey approved (ADR 0011 §3a).
      const key = await keyRow(id);
      const policy = sessionKeyPolicyOf(key, account!, MULTIVAULT);
      expect(policy).toMatchObject({ sessionKey: device.address, depositCap: DEPOSIT, quota: QUOTA });
      const days = (key.validUntil.getTime() - key.createdAt.getTime()) / 86_400_000;
      expect(Math.round(days)).toBe(30);
      expect(created.approval.challenge).toBe(
        webAuthnChallenge(sessionKeyEnableHash(policy, CHAIN_ID, 1)),
      );
      expect(key.permissionId).toBe(sessionKeyPermissionId(policy));

      // First +1: the device's first operation installs it (enable mode).
      await plusOne(userId, recipients[0]!);
      const first = await signWithDevice(userId, device, id);
      expect(first.submitted?.status).toBe(200);
      const enableOp = infra.sent.at(-1)!;
      expect(mode(enableOp)).toBe("0x01");
      const [validatorData, , , enableSig, userOpSig] = decodeAbiParameters(
        [{ type: "bytes" }, { type: "bytes" }, { type: "bytes" }, { type: "bytes" }, { type: "bytes" }],
        slice(enableOp.signature, 20),
      );
      expect(validatorData).toBe(sessionKeyValidatorData(policy));
      expect(enableSig).toBe(key.enableSignature);
      expect(
        await recoverAddress({
          hash: sessionKeyDigest(memberUserOperationHash(enableOp, CHAIN_ID)),
          signature: slice(userOpSig, 1),
        }),
      ).toBe(device.address);

      infra.mine();
      await trackMemberOperations(db, infra.bundler, { userId });
      expect((await keyRow(id)).status).toBe("active");

      // Two more +1s: one operation, default mode, still no prompt.
      await plusOne(userId, recipients[1]!);
      await plusOne(userId, recipients[2]!);
      const second = await signWithDevice(userId, device, id);
      expect(second.submitted?.body.count).toBe(2);
      const op = infra.sent.at(-1)!;
      expect(mode(op)).toBe("0x00");
      expect(op.signature.length).toBe(2 + 2 * 66);
      for (const call of decodeKernelExecute(op.callData)) {
        expect(decodeMultiVaultCall(call.data!).receiver).toBe(op.sender);
      }
      expect((await keyRow(id)).used).toBe(2);

      const list = await app.inject({ method: "GET", url: "/me/session-keys", headers: auth(userId) });
      const items = (JSON.parse(list.payload) as MemberSessionKeyListResponse).items;
      expect(items).toEqual([
        expect.objectContaining({ id, label: "Firefox on Linux", status: "active", used: 2, usable: true }),
      ]);
    });

    it("stops signing at the quota and near expiry", async () => {
      const { userId, passkey, recipients } = await member("limits", 1);
      const { device, id } = await approvedDevice(userId, passkey);
      await plusOne(userId, recipients[0]!);

      await db.update(memberSessionKeys).set({ used: QUOTA }).where(eq(memberSessionKeys.id, id));
      expect((await signWithDevice(userId, device, id)).prepared).toEqual({
        status: "session_key_unusable",
        pending: 1,
      });
      await db
        .update(memberSessionKeys)
        .set({ used: 0, validUntil: new Date(Date.now() + 10 * 60_000) })
        .where(eq(memberSessionKeys.id, id));
      expect((await signWithDevice(userId, device, id)).prepared.status).toBe("session_key_unusable");
      // The row still counts in the app, "not signed yet".
      const [row] = await db.select().from(memberAttestations).where(eq(memberAttestations.userId, userId));
      expect(row!.status).toBe("pending");
    });

    it("rejects a signature from another key", async () => {
      const { userId, passkey, recipients } = await member("forged", 1);
      const { id } = await approvedDevice(userId, passkey);
      await plusOne(userId, recipients[0]!);
      const stranger = privateKeyToAccount(generatePrivateKey());
      const { submitted } = await signWithDevice(userId, stranger, id);
      expect(submitted?.status).toBe(400);
      expect(submitted?.body).toEqual({ error: "verification_failed" });
      expect((await db.select().from(memberAttestations).where(eq(memberAttestations.userId, userId)))[0]!.status).toBe(
        "pending",
      );
    });

    it("leaves mission-like rows and deposits above the cap to the passkey", async () => {
      const { userId, passkey } = await member("scope", 0);
      const { device, id } = await approvedDevice(userId, passkey);
      const termId = `0x${"5a".repeat(32)}`;
      infra.terms.add(termId);
      await db.insert(memberAttestations).values([
        { userId, action: "deposit", sourceType: "mission_validation", sourceId: randomUUID(), termId, assetsWei: DEPOSIT.toString() },
        { userId, action: "deposit", sourceType: "certification", sourceId: randomUUID(), termId, assetsWei: (DEPOSIT * 2n).toString() },
      ]);
      expect((await signWithDevice(userId, device, id)).prepared).toEqual({ status: "nothing_to_sign", pending: 2 });
      // The passkey path still signs them.
      const withPasskey = await post<PrepareMemberOperationResponse>(userId, "/me/member-signing/prepare", {});
      expect(withPasskey.body).toMatchObject({ status: "ready", signer: "passkey" });
      expect(withPasskey.body.status === "ready" && withPasskey.body.operation.count).toBe(2);
    });

    it("drops an approval made stale by another install", async () => {
      const { userId, passkey, recipients } = await member("stale", 1);
      const { device, id } = await approvedDevice(userId, passkey);
      await plusOne(userId, recipients[0]!);
      const [account] = await db.select().from(memberAccounts).where(eq(memberAccounts.userId, userId));
      infra.kernelNonces.set(getAddress(account!.address), 2);
      expect((await signWithDevice(userId, device, id)).prepared.status).toBe("session_key_unusable");
      expect(await keyRow(id)).toMatchObject({ status: "revoked", enableSignature: null });
    });

    it("removes a device: at once if never installed, with the passkey once installed", async () => {
      const { userId, passkey, recipients } = await member("revoke", 1);

      const unused = await approvedDevice(userId, passkey);
      const revokedAtOnce = await post<RevokeMemberSessionKeyResponse>(
        userId,
        `/me/session-keys/${unused.id}/revoke`,
      );
      expect(revokedAtOnce.body).toEqual({ status: "revoked" });
      expect(await keyRow(unused.id)).toMatchObject({ status: "revoked", enableSignature: null });

      const { device, id } = await approvedDevice(userId, passkey);
      await plusOne(userId, recipients[0]!);
      await installWithDevice(userId, device, id);
      const [account] = await db.select().from(memberAccounts).where(eq(memberAccounts.userId, userId));
      const key = await keyRow(id);
      expect(infra.permissions.has(`${getAddress(account!.address)}:${key.permissionId}`)).toBe(true);

      const revoke = await post<RevokeMemberSessionKeyResponse>(userId, `/me/session-keys/${id}/revoke`);
      if (revoke.body.status !== "ready") throw new Error("expected an operation to sign");
      expect(revoke.body.signer).toBe("passkey");
      const submitted = await post<{ status: string }>(
        userId,
        `/me/member-signing/operations/${revoke.body.operation.id}/submit`,
        assertionFor(passkey, revoke.body.operation.challenge),
      );
      expect(submitted.status).toBe(200);
      const op = infra.sent.at(-1)!;
      expect(decodeKernelExecute(op.callData)).toEqual([
        { ...uninstallSessionKeyCall(sessionKeyPolicyOf(key, account!, MULTIVAULT)), value: 0n },
      ]);
      expect((await keyRow(id)).status).toBe("revoking");

      infra.mine();
      await trackMemberOperations(db, infra.bundler, { userId });
      expect(await keyRow(id)).toMatchObject({ status: "revoked", enableSignature: null });
      expect(infra.permissions.has(`${getAddress(account!.address)}:${key.permissionId}`)).toBe(false);
      expect((await signWithDevice(userId, device, id)).prepared.status).toBe("session_key_unusable");
    });

    it("shows which +1s the attester's own account confirmed", async () => {
      const { userId, passkey, recipients } = await member("proof", 2);
      const { device, id } = await approvedDevice(userId, passkey);
      const signed = await plusOne(userId, recipients[0]!);
      await installWithDevice(userId, device, id);
      // A +1 recorded by All-Aboard alone: no deposit from the attester's account.
      const unsigned = await plusOne(userId, recipients[1]!);
      // The operator has published both (ADR 0009): terms and proof.
      for (const certificationId of [signed, unsigned]) {
        await db
          .update(certifications)
          .set({
            publishedAt: new Date(),
            attestationTripleId: `0x${"aa".repeat(32)}`,
            claimTripleId: `0x${"bb".repeat(32)}`,
          })
          .where(eq(certifications.id, certificationId));
      }
      const [account] = await db.select().from(memberAccounts).where(eq(memberAccounts.userId, userId));

      const proofOf = async (recipient: string, certificationId: string) => {
        const res = await app.inject({ method: "GET", url: `/users/${recipient}/certifications` });
        expect(res.statusCode).toBe(200);
        const body = JSON.parse(res.payload) as UserCertificationsResponse;
        return body.items.flatMap((group) => group.items).find((item) => item.id === certificationId)?.proof;
      };
      expect((await proofOf(recipients[0]!, signed))?.signedByAttester).toEqual({
        account: account!.address,
        txHash: `0x${"ab".repeat(32)}`,
      });
      const plain = await proofOf(recipients[1]!, unsigned);
      expect(plain).toBeDefined();
      expect(plain?.signedByAttester).toBeUndefined();
    });

    describe("resource votes (#216)", () => {
      /** A published resource on a subject the voter asked about, with its terms on-chain. */
      async function votableResource(voterId: string) {
        const author = await createUser(`author-${randomUUID().slice(0, 6)}`);
        const slug = `votes-${randomUUID().slice(0, 12)}`;
        const [subject] = await db.insert(subjects).values({ name: slug, slug }).returning({ id: subjects.id });
        await db.insert(helpRequests).values({ title: `Help ${randomUUID()}`, authorId: voterId, subjectId: subject!.id });
        const [resource] = await db
          .insert(resources)
          .values({ title: "Resource", body: "Body", userId: author, subjectId: subject!.id, status: "published" })
          .returning({ id: resources.id });
        const terms = resourceTerms({ profileOrigin: PROFILE_ORIGIN, resourceId: resource!.id, authorId: author });
        infra.terms.add(terms.claim.id.toLowerCase());
        infra.terms.add(terms.againstId.toLowerCase());
        return { id: resource!.id, terms };
      }

      async function vote(userId: string, resourceId: string, payload: Record<string, unknown> | null) {
        const res = await app.inject({
          method: payload ? "PUT" : "DELETE",
          url: `/resources/${resourceId}/vote`,
          headers: auth(userId),
          ...(payload ? { payload } : {}),
        });
        expect(res.statusCode).toBe(payload ? 200 : 204);
      }

      /** The calls of the last operation sent, as `action:termId`. */
      function lastCalls() {
        return decodeKernelExecute(infra.sent.at(-1)!.callData).map((call) => {
          const decoded = decodeMultiVaultCall(call.data!);
          return `${decoded.functionName}:${decoded.termId.toLowerCase()}`;
        });
      }

      async function sign(userId: string, device: ReturnType<typeof privateKeyToAccount>, id: string) {
        const { prepared, submitted } = await signWithDevice(userId, device, id);
        expect(prepared).toMatchObject({ status: "ready", signer: "session_key" });
        expect(submitted).toMatchObject({ status: 200 });
        infra.mine();
        await trackMemberOperations(db, infra.bundler, { userId });
      }

      it("votes, switches in one operation and withdraws from the member's account", async () => {
        const { userId, passkey } = await member("voter", 0);
        const { device, id } = await approvedDevice(userId, passkey);
        const resource = await votableResource(userId);
        const claim = resource.terms.claim.id.toLowerCase();
        const against = resource.terms.againstId.toLowerCase();

        await vote(userId, resource.id, { value: 1 });
        await sign(userId, device, id);
        expect(lastCalls()).toEqual([`deposit:${claim}`]);
        const [account] = await db.select().from(memberAccounts).where(eq(memberAccounts.userId, userId));
        const position = (term: string) => infra.shares.get(`${getAddress(account!.address)}:${term}`) ?? 0n;
        expect(position(claim)).toBeGreaterThan(0n);

        const votes = await app.inject({ method: "GET", url: `/resources/${resource.id}/votes`, headers: auth(userId) });
        expect((JSON.parse(votes.payload) as ResourceVotesResponse).viewer.vote?.signature).toEqual({
          status: "confirmed",
          account: account!.address,
          txHash: `0x${"ab".repeat(32)}`,
        });

        // Switch: redeem the +1, then deposit against, in one operation.
        await vote(userId, resource.id, { value: -1, reason: "outdated" });
        await sign(userId, device, id);
        expect(lastCalls()).toEqual([`redeem:${claim}`, `deposit:${against}`]);
        expect(position(claim)).toBe(0n);
        expect(position(against)).toBeGreaterThan(0n);

        // Withdraw: redeem what is held.
        await vote(userId, resource.id, null);
        await sign(userId, device, id);
        expect(lastCalls()).toEqual([`redeem:${against}`]);
        expect(position(against)).toBe(0n);
      });

      it("drops unsigned steps when the vote changes again, and keeps a matching one", async () => {
        const { userId } = await member("flipper", 0);
        const resource = await votableResource(userId);
        const rows = async () => {
          const [voteRow] = await db
            .select({ id: resourceVotes.id })
            .from(resourceVotes)
            .where(eq(resourceVotes.resourceId, resource.id));
          return db
            .select({ action: memberAttestations.action, status: memberAttestations.status, termId: memberAttestations.termId })
            .from(memberAttestations)
            .where(eq(memberAttestations.sourceId, voteRow!.id));
        };

        await vote(userId, resource.id, { value: 1 });
        await vote(userId, resource.id, { value: -1, reason: "incorrect" });
        await vote(userId, resource.id, { value: -1, reason: "outdated" });
        const live = (await rows()).filter((row) => row.status === "pending");
        // Nothing was signed: one deposit against, nothing to redeem.
        expect(live).toEqual([{ action: "deposit", status: "pending", termId: resource.terms.againstId }]);

        await vote(userId, resource.id, null);
        expect((await rows()).filter((row) => row.status === "pending")).toEqual([]);
      });

      it("waits for the redeem to land before depositing on the other side", async () => {
        const { userId, passkey } = await member("patient", 0);
        const { device, id } = await approvedDevice(userId, passkey);
        const resource = await votableResource(userId);

        await vote(userId, resource.id, { value: 1 });
        await signWithDevice(userId, device, id);
        // The +1 is sent, not mined: the switch must not deposit against yet.
        await vote(userId, resource.id, { value: -1, reason: "off_topic" });
        const early = await signWithDevice(userId, device, id);
        expect(early.prepared.status).toBe("nothing_to_sign");

        infra.mine();
        await trackMemberOperations(db, infra.bundler, { userId });
        await sign(userId, device, id);
        expect(lastCalls()).toEqual([
          `redeem:${resource.terms.claim.id.toLowerCase()}`,
          `deposit:${resource.terms.againstId.toLowerCase()}`,
        ]);
      });

      it("cancels unsigned votes when the resource is deleted", async () => {
        const { userId } = await member("orphan-vote", 0);
        const resource = await votableResource(userId);
        await vote(userId, resource.id, { value: 1 });
        const [resourceRow] = await db.select().from(resources).where(eq(resources.id, resource.id));
        const res = await app.inject({
          method: "DELETE",
          url: `/resources/${resource.id}`,
          headers: { authorization: `Bearer ${app.jwt.sign({ sub: resourceRow!.userId, role: "admin" })}` },
        });
        expect(res.statusCode).toBe(204);
        const pending = await db
          .select({ id: memberAttestations.id })
          .from(memberAttestations)
          .where(and(eq(memberAttestations.userId, userId), eq(memberAttestations.status, "pending")));
        expect(pending).toEqual([]);
      });
    });

    it("signs a +1 for a team in one operation, and its withdrawal in another (projects.md, slice 11)", async () => {
      const { userId, passkey } = await member("team-voter", 0);
      const { device, id } = await approvedDevice(userId, passkey);
      const people = await Promise.all(["owner", "bob", "carol"].map((name) => createUser(`team-${name}`)));
      const [owner, ...others] = people as [string, ...string[]];
      const [project] = await db
        .insert(projects)
        .values({ ownerId: owner, title: "Bike map", summary: "A map of bike lanes." })
        .returning({ id: projects.id });
      const projectId = project!.id;
      await db
        .insert(projectContributors)
        .values(others.map((contributor) => ({ projectId, userId: contributor, status: "accepted" as const, confirmedAt: new Date() })));
      const claims = people.map((person) =>
        projectTerms({ profileOrigin: PROFILE_ORIGIN, projectId, ownerId: person }).claim.id.toLowerCase(),
      );
      const url = `/projects/${projectId}/vote`;
      const send = async (method: "PUT" | "DELETE") => {
        const res = await app.inject({ method, url, headers: auth(userId) });
        expect(res.statusCode).toBe(method === "PUT" ? 200 : 204);
      };
      const signature = async () => {
        const res = await app.inject({ method: "GET", url: `/projects/${projectId}`, headers: auth(userId) });
        return (JSON.parse(res.payload) as ProjectResponse).item.viewerVoteSignature;
      };
      const calls = () =>
        decodeKernelExecute(infra.sent.at(-1)!.callData).map((call) => {
          const decoded = decodeMultiVaultCall(call.data!);
          return `${decoded.functionName}:${decoded.termId.toLowerCase()}`;
        });
      const sign = async () => {
        const { submitted } = await signWithDevice(userId, device, id);
        infra.mine();
        await trackMemberOperations(db, infra.bundler, { userId });
        return submitted?.body.count;
      };

      await send("PUT");
      // The owner's claim is on-chain first: the +1 is not confirmed until everyone's deposit is.
      infra.terms.add(claims[0]!);
      expect(await sign()).toBe(1);
      expect((await signature())?.status).toBe("pending");
      for (const claim of claims) infra.terms.add(claim);
      expect(await sign()).toBe(2);
      expect(calls().sort()).toEqual(claims.slice(1).map((claim) => `deposit:${claim}`).sort());
      expect(await signature()).toMatchObject({ status: "confirmed", txHash: `0x${"ab".repeat(32)}` });

      // Bob leaves: nobody signs anything, and the withdrawal still takes back his deposit.
      const left = await app.inject({
        method: "PATCH",
        url: `/projects/${projectId}/contributors/me`,
        headers: auth(others[0]!),
        payload: { status: "left" },
      });
      expect(left.statusCode).toBe(200);
      expect(await sign()).toBeUndefined();
      await send("DELETE");
      expect(await sign()).toBe(3);
      expect(calls().sort()).toEqual(claims.map((claim) => `redeem:${claim}`).sort());
      const [account] = await db.select().from(memberAccounts).where(eq(memberAccounts.userId, userId));
      for (const claim of claims) {
        expect(infra.shares.get(`${getAddress(account!.address)}:${claim}`) ?? 0n).toBe(0n);
      }

      // A new +1 with every claim on-chain: one operation for the whole team of the moment.
      await send("PUT");
      expect(await sign()).toBe(2);
      expect(calls().sort()).toEqual([claims[0]!, claims[2]!].map((claim) => `deposit:${claim}`).sort());
      expect((await signature())?.status).toBe("confirmed");
    });

    it("stops listing the devices of an account whose owner passkey was deleted", async () => {
      const { userId, passkey, recipients } = await member("rotate", 1);
      const { device, id } = await approvedDevice(userId, passkey);
      await plusOne(userId, recipients[0]!);
      await installWithDevice(userId, device, id);

      const second = simulatedPasskey();
      await insertPasskey(db, {
        userId,
        credentialId: second.credentialId,
        publicKey: second.cose,
        counter: 0,
        deviceType: "multiDevice",
        backedUp: true,
      });
      const [owner] = await db
        .select({ id: webauthnCredentials.id })
        .from(webauthnCredentials)
        .where(eq(webauthnCredentials.credentialId, passkey.credentialId));
      const deleted = await app.inject({
        method: "DELETE",
        url: `/auth/passkey/credentials/${owner!.id}`,
        headers: auth(userId),
      });
      expect(deleted.statusCode).toBe(204);

      const accounts = await db.select().from(memberAccounts).where(eq(memberAccounts.userId, userId));
      expect(accounts).toHaveLength(2);
      const list = await app.inject({ method: "GET", url: "/me/session-keys", headers: auth(userId) });
      expect((JSON.parse(list.payload) as MemberSessionKeyListResponse).items).toEqual([]);

      const fresh = await approvedDevice(userId, second);
      const after = await app.inject({ method: "GET", url: "/me/session-keys", headers: auth(userId) });
      expect(
        (JSON.parse(after.payload) as MemberSessionKeyListResponse).items.map((item) => item.id),
      ).toEqual([fresh.id]);

      // Withdrawing the +1 signed by the old account queues a redeem nobody can
      // sign any more: the next prepare drops it, so the prompt does not wait forever.
      const [cert] = await db
        .select({ id: certifications.id, recipientId: certifications.recipientId })
        .from(certifications)
        .where(eq(certifications.attesterId, userId));
      const withdrawn = await app.inject({
        method: "DELETE",
        url: `/users/${cert!.recipientId}/certifications/${cert!.id}`,
        headers: auth(userId),
      });
      expect(withdrawn.statusCode).toBe(204);
      const prepared = await post<PrepareMemberOperationResponse>(userId, "/me/member-signing/prepare", {
        sessionKeyId: fresh.id,
      });
      expect(prepared.body).toMatchObject({ status: "nothing_to_sign", pending: 1 });
      const stale = await db
        .select({ status: memberAttestations.status, error: memberAttestations.error })
        .from(memberAttestations)
        .where(and(eq(memberAttestations.sourceId, cert!.id), eq(memberAttestations.action, "redeem")));
      expect(stale).toEqual([{ status: "cancelled", error: "previous account" }]);
      const again = await post<PrepareMemberOperationResponse>(userId, "/me/member-signing/prepare", {
        sessionKeyId: fresh.id,
      });
      expect(again.body).toMatchObject({ pending: 0 });
    });
  },
);
