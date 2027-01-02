import { generateKeyPairSync, randomUUID } from "node:crypto";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { calculateAtomId, calculateTripleId } from "@0xintuition/ids";
import {
  accountAtom,
  LINKED_ACCOUNT_PREDICATE,
  MEMBER_ACCOUNT_FACTORY_VERSION,
  memberAccountAddress,
  personAtom,
} from "@allaboard/blockchain";
import type {
  MemberAccountResponse,
  PasskeyCredentialListResponse,
} from "@allaboard/types";
import { isoCBOR } from "@simplewebauthn/server/helpers";
import { parseEther, stringToHex, type Hex } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../app";
import { deletePasskeyForUser, insertPasskey } from "../../auth/passkey/credentials";
import { seedUsers } from "../../db/seed";
import {
  memberAccounts,
  memberAccountTopUps,
  outboxEvents,
  users,
} from "../../db/schema";
import { ensureMigrated } from "../../test/ensure-migrated.js";
import type { IntuitionChain, TripleSpec } from "../chain";
import { processMemberAccountEvents } from "../member-account-publisher";
import {
  ensureMemberAccount,
  MEMBER_ACCOUNT_CREATED_EVENT,
  p256PasskeyKey,
} from "./accounts";
import {
  DEFAULT_TOP_UP_BELOW,
  DEFAULT_TOP_UP_TARGET,
  loadTopUpConfig,
  topUpAmount,
  topUpMemberAccounts,
} from "./top-ups";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

const ORIGIN = "https://dev.allaboard.fr";

/** COSE_Key of a fresh P-256 key, as WebAuthn stores it. */
function p256Cose() {
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const x = new Uint8Array(Buffer.from(jwk.x!, "base64url"));
  const y = new Uint8Array(Buffer.from(jwk.y!, "base64url"));
  const cose = isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, x],
      [-3, y],
    ]),
  );
  return { cose, x: BigInt(`0x${Buffer.from(x).toString("hex")}`), y: BigInt(`0x${Buffer.from(y).toString("hex")}`) };
}

function rs256Cose() {
  const { publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" });
  return isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [1, 3],
      [3, -257],
      [-1, new Uint8Array(Buffer.from(jwk.n!, "base64url"))],
      [-2, new Uint8Array(Buffer.from(jwk.e!, "base64url"))],
    ]),
  );
}

function credentialId(): string {
  return Buffer.from(randomUUID().replaceAll("-", ""), "hex").toString("base64url");
}

describe("p256PasskeyKey", () => {
  it("reads x and y of an ES256 key", () => {
    const { cose, x, y } = p256Cose();
    const id = credentialId();
    expect(p256PasskeyKey({ publicKey: cose, credentialId: id })).toEqual({ x, y, credentialId: id });
  });

  it("refuses RS256 and garbage", () => {
    expect(p256PasskeyKey({ publicKey: rs256Cose(), credentialId: credentialId() })).toBeNull();
    expect(p256PasskeyKey({ publicKey: new Uint8Array([1, 2, 3]), credentialId: "x" })).toBeNull();
  });
});

describe("top-up config", () => {
  it("defaults to a 20-attestation quota refilled under 5", () => {
    const config = loadTopUpConfig({});
    expect(config.targetWei).toBe(parseEther(DEFAULT_TOP_UP_TARGET));
    expect(config.belowWei).toBe(parseEther(DEFAULT_TOP_UP_BELOW));
  });

  it("caps the threshold at the target and ignores bad values", () => {
    const config = loadTopUpConfig({ AA_ACCOUNT_TOP_UP_TARGET: "0.1", AA_ACCOUNT_TOP_UP_BELOW: "1" });
    expect(config.belowWei).toBe(parseEther("0.1"));
    expect(loadTopUpConfig({ AA_ACCOUNT_TOP_UP_TARGET: "abc" }).targetWei).toBe(parseEther("0.2"));
  });

  it("tops up to the target only under the threshold", () => {
    const config = loadTopUpConfig({});
    expect(topUpAmount(0n, config)).toBe(parseEther("0.2"));
    expect(topUpAmount(parseEther("0.04"), config)).toBe(parseEther("0.16"));
    expect(topUpAmount(parseEther("0.05"), config)).toBe(0n);
  });
});

/** In-memory MultiVault and balances. Atom ids use the UTF-8 bytes, as the real client. */
function fakeChain(balances = new Map<string, bigint>()) {
  const terms = new Set<string>();
  const atoms: string[][] = [];
  const triples: TripleSpec[][] = [];
  const transfers: { to: string; value: bigint }[] = [];
  let tx = 0;
  const hash = () => {
    tx += 1;
    return { hash: `0x${tx.toString(16).padStart(64, "0")}` as Hex, blockNumber: BigInt(tx) };
  };
  const chain: IntuitionChain = {
    operatorAddress: "0x0000000000000000000000000000000000000001",
    multiVaultAddress: "0x0000000000000000000000000000000000000002",
    async isTermCreated(id) {
      return terms.has(id);
    },
    async createAtoms(data) {
      atoms.push(data);
      for (const item of data) terms.add(calculateAtomId(stringToHex(item)));
      return hash();
    },
    async createTriples(list) {
      triples.push(list);
      for (const t of list) {
        for (const id of [t.subjectId, t.predicateId, t.objectId]) {
          if (!terms.has(id)) throw new Error("MultiVault_TermDoesNotExist");
        }
        terms.add(calculateTripleId(t.subjectId, t.predicateId, t.objectId));
      }
      return hash();
    },
    async balance() {
      return "10";
    },
    async balanceOf(address) {
      // Accounts of other test files count as full.
      return balances.get(address) ?? parseEther("1");
    },
    async transfer(to, value) {
      transfers.push({ to, value });
      balances.set(to, (balances.get(to) ?? 0n) + value);
      return hash();
    },
  };
  return { chain, terms, atoms, triples, transfers, balances };
}

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "member accounts (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    const run = randomUUID().slice(0, 8);

    async function createUser(name: string) {
      const email = `account-${name}-${run}@test.local`;
      await seedUsers(db, [
        { email, role: "student", password: seedPassword, fullName: `${name} ${run}` },
      ]);
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return row!.id;
    }

    async function addPasskey(userId: string, publicKey: Uint8Array) {
      return insertPasskey(db, {
        userId,
        credentialId: credentialId(),
        publicKey,
        counter: 0,
        deviceType: "multiDevice",
        backedUp: true,
      });
    }

    async function events(accountId: string) {
      return db
        .select()
        .from(outboxEvents)
        .where(
          and(
            eq(outboxEvents.eventType, MEMBER_ACCOUNT_CREATED_EVENT),
            eq(outboxEvents.aggregateId, accountId),
          ),
        );
    }

    function get(url: string, userId: string) {
      return app.inject({
        method: "GET",
        url,
        headers: { authorization: `Bearer ${app.jwt.sign({ sub: userId })}` },
      });
    }

    beforeAll(async () => {
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      app = await buildApp({ pool });
    });

    afterAll(async () => {
      await app.close();
      await pool.end();
    });

    it("needs a P-256 passkey: none, or RS256 only", async () => {
      const userId = await createUser("rsa");
      expect(await ensureMemberAccount(db, userId)).toBeNull();
      await addPasskey(userId, rs256Cose());
      expect(await ensureMemberAccount(db, userId)).toBeNull();

      const res = await get("/me/member-account", userId);
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload)).toEqual({ status: "needs_passkey", previousAccounts: [] });
    });

    it("stores the counterfactual address once, for several passkeys", async () => {
      const userId = await createUser("multi");
      const first = p256Cose();
      const owner = await addPasskey(userId, first.cose);
      const account = await ensureMemberAccount(db, userId);
      expect(account).not.toBeNull();
      expect(account!.address).toBe(
        memberAccountAddress({ x: first.x, y: first.y, credentialId: owner.credentialId }),
      );
      expect(account!.ownerCredentialId).toBe(owner.id);
      expect(account!.factoryVersion).toBe(MEMBER_ACCOUNT_FACTORY_VERSION);
      expect(await events(account!.id)).toHaveLength(1);

      // A second device: same account, and both passkeys still log in (no unique index).
      const second = await addPasskey(userId, p256Cose().cose);
      const again = await ensureMemberAccount(db, userId);
      expect(again!.id).toBe(account!.id);

      const list = JSON.parse((await get("/auth/passkey/credentials", userId)).payload) as PasskeyCredentialListResponse;
      expect(list.items).toHaveLength(2);
      const byId = new Map(list.items.map((item) => [item.id, item]));
      expect(byId.get(owner.id)).toMatchObject({ signsOnIntuition: true, ownsAccount: true });
      expect(byId.get(second.id)).toMatchObject({ signsOnIntuition: true, ownsAccount: false });

      const res = await get("/me/member-account", userId);
      const body = JSON.parse(res.payload) as MemberAccountResponse;
      expect(body.status).toBe("ready");
      if (body.status === "ready") {
        expect(body.account.address).toBe(account!.address);
        expect(body.previousAccounts).toEqual([]);
      }
    });

    it("gives a new account when the owner passkey is deleted; the old one stays", async () => {
      const userId = await createUser("lost");
      const owner = await addPasskey(userId, p256Cose().cose);
      const old = await ensureMemberAccount(db, userId);
      await addPasskey(userId, p256Cose().cose);

      const res = await app.inject({
        method: "DELETE",
        url: `/auth/passkey/credentials/${owner.id}`,
        headers: { authorization: `Bearer ${app.jwt.sign({ sub: userId })}` },
      });
      expect(res.statusCode).toBe(204);

      const body = JSON.parse((await get("/me/member-account", userId)).payload) as MemberAccountResponse;
      expect(body.status).toBe("ready");
      if (body.status !== "ready") return;
      expect(body.account.address).not.toBe(old!.address);
      expect(body.previousAccounts.map((a) => a.address)).toEqual([old!.address]);

      const [current] = await db
        .select()
        .from(memberAccounts)
        .where(eq(memberAccounts.address, body.account.address));
      expect(await events(current!.id)).toHaveLength(1);
    });

    it("orphans the account when the last passkey goes", async () => {
      const userId = await createUser("orphan");
      const owner = await addPasskey(userId, p256Cose().cose);
      const account = await ensureMemberAccount(db, userId);
      expect(await deletePasskeyForUser(db, owner.id, userId)).toBe("deleted");
      expect(await ensureMemberAccount(db, userId)).toBeNull();
      const [row] = await db.select().from(memberAccounts).where(eq(memberAccounts.id, account!.id));
      expect(row!.ownerCredentialId).toBeNull();
    });

    it("links the account to the profile, once", async () => {
      const userId = await createUser("link");
      await addPasskey(userId, p256Cose().cose);
      const account = await ensureMemberAccount(db, userId);
      const fake = fakeChain();

      const result = await processMemberAccountEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [account!.id],
      });
      expect(result.linked).toBe(1);

      // Person, predicate (missing on a fresh network) and the checksummed address as UTF-8.
      expect(fake.atoms).toEqual([
        [personAtom(ORIGIN, userId).data, LINKED_ACCOUNT_PREDICATE.data, account!.address],
      ]);
      const person = personAtom(ORIGIN, userId).id;
      const accountId = accountAtom(account!.address).id;
      expect(fake.terms.has(accountId)).toBe(true);
      expect(fake.triples).toEqual([
        [{ subjectId: person, predicateId: LINKED_ACCOUNT_PREDICATE.id, objectId: accountId, id: expect.any(String) }],
      ]);

      const [row] = await db.select().from(memberAccounts).where(eq(memberAccounts.id, account!.id));
      expect(row!.linkTripleId).toBe(calculateTripleId(person, LINKED_ACCOUNT_PREDICATE.id, accountId));
      expect(row!.linkTxHash).toMatch(/^0x[0-9a-f]{64}$/);
      expect(row!.linkedAt).not.toBeNull();
      const [event] = await events(account!.id);
      expect(event!.processedAt).not.toBeNull();

      const again = await processMemberAccountEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [account!.id],
      });
      expect(again.linked).toBe(0);
      expect(fake.triples).toHaveLength(1);
    });

    it("retries a failed link later", async () => {
      const userId = await createUser("link-retry");
      await addPasskey(userId, p256Cose().cose);
      const account = await ensureMemberAccount(db, userId);
      const fake = fakeChain();
      fake.chain.createTriples = async () => {
        throw new Error("rpc down");
      };
      const now = new Date();
      const result = await processMemberAccountEvents(db, fake.chain, {
        profileOrigin: ORIGIN,
        onlyIds: [account!.id],
        now: () => now,
      });
      expect(result.errors).toBe(1);
      const [row] = await db.select().from(memberAccounts).where(eq(memberAccounts.id, account!.id));
      expect(row!.publishAttempts).toBe(1);
      expect(row!.publishError).toBe("rpc down");
      expect(row!.nextPublishAt!.getTime()).toBeGreaterThan(now.getTime());
      const [event] = await events(account!.id);
      expect(event!.processedAt).toBeNull();
    });

    it("tops up linked accounts under the threshold and refills them", async () => {
      const config = loadTopUpConfig({});
      const linkedUser = await createUser("topup");
      await addPasskey(linkedUser, p256Cose().cose);
      const linked = await ensureMemberAccount(db, linkedUser);
      const unlinkedUser = await createUser("topup-unlinked");
      await addPasskey(unlinkedUser, p256Cose().cose);
      const unlinked = await ensureMemberAccount(db, unlinkedUser);

      const fake = fakeChain(new Map([
        [linked!.address, 0n],
        [unlinked!.address, 0n],
      ]));
      await processMemberAccountEvents(db, fake.chain, { profileOrigin: ORIGIN, onlyIds: [linked!.id] });

      const first = await topUpMemberAccounts(db, fake.chain, { config });
      expect(first.toppedUp).toBe(1);
      expect(fake.transfers).toEqual([{ to: linked!.address, value: parseEther("0.2") }]);
      const rows = await db
        .select()
        .from(memberAccountTopUps)
        .where(eq(memberAccountTopUps.accountId, linked!.id));
      expect(rows).toHaveLength(1);
      expect(rows[0]!.amountWei).toBe(parseEther("0.2").toString());

      // Full: nothing to do. After 16 attestations (0.16 spent): refill to the target.
      await topUpMemberAccounts(db, fake.chain, { config });
      expect(fake.transfers).toHaveLength(1);
      fake.balances.set(linked!.address, parseEther("0.04"));
      await topUpMemberAccounts(db, fake.chain, { config });
      expect(fake.transfers[1]).toEqual({ to: linked!.address, value: parseEther("0.16") });
      expect(fake.transfers.some((t) => t.to === unlinked!.address)).toBe(false);
    });

    it("caps the number of top-ups per run", async () => {
      const config = loadTopUpConfig({});
      const balances = new Map<string, bigint>();
      const fake = fakeChain(balances);
      for (const name of ["cap-a", "cap-b"]) {
        const userId = await createUser(name);
        await addPasskey(userId, p256Cose().cose);
        const account = await ensureMemberAccount(db, userId);
        balances.set(account!.address, 0n);
        await processMemberAccountEvents(db, fake.chain, { profileOrigin: ORIGIN, onlyIds: [account!.id] });
      }
      const result = await topUpMemberAccounts(db, fake.chain, { config, maxTopUps: 1 });
      expect(result.toppedUp).toBe(1);
      expect(fake.transfers).toHaveLength(1);
    });
  },
);
