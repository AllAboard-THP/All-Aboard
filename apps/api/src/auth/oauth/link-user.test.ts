import { randomUUID } from "node:crypto";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { oauthAccounts, users } from "../../db/schema.js";
import { ensureMigrated } from "../../test/ensure-migrated.js";
import {
  createPasskeyRegistrationOptions,
  verifyPasskeyRegistration,
} from "../passkey/register.js";
import { registerUser } from "../register.js";
import { connectGoogleAccount, linkGoogleUser } from "./link-user.js";
import type { GoogleUserProfile } from "./google-client.js";

// Only the authenticator's answer is faked: the sign-up itself runs for real.
vi.mock("@simplewebauthn/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@simplewebauthn/server")>()),
  verifyRegistrationResponse: async ({ response }: { response: { id: string } }) => ({
    verified: true,
    registrationInfo: {
      credential: { id: response.id, publicKey: new Uint8Array([1, 2, 3]), counter: 0 },
      credentialDeviceType: "singleDevice",
      credentialBackedUp: false,
    },
  }),
}));

const profile: GoogleUserProfile = {
  sub: "google-sub-123",
  email: "newuser@example.com",
  emailVerified: true,
  name: "New User",
  picture: "https://example.com/avatar.png",
};

describe("linkGoogleUser", () => {
  it("returns email_not_verified when Google email is not verified", async () => {
    const db = {} as never;
    const result = await linkGoogleUser(db, {
      ...profile,
      emailVerified: false,
    });
    expect(result).toBe("email_not_verified");
  });
});

describe.skipIf(!process.env.DATABASE_URL)("linkGoogleUser (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
  });

  afterAll(async () => {
    await pool.end();
  });

  /** Signs up with a passkey, as `POST /auth/passkey/register/*` does. */
  async function signUpWithPasskey(email: string): Promise<string> {
    const options = await createPasskeyRegistrationOptions(db, {
      fullName: "Passkey Member",
      email,
      acceptCgu: true,
    });
    if (typeof options === "string") throw new Error(options);
    const credentialId = `cred-${randomUUID()}`;
    const result = await verifyPasskeyRegistration(db, {
      id: credentialId,
      rawId: credentialId,
      type: "public-key",
      response: {
        clientDataJSON: Buffer.from(
          JSON.stringify({ challenge: options.challenge, type: "webauthn.create" }),
        ).toString("base64url"),
        attestationObject: "unused",
      },
      clientExtensionResults: {},
    } satisfies RegistrationResponseJSON);
    if (typeof result === "string") throw new Error(result);
    return result.userId;
  }

  it("creates the user and the oauth account, then finds it again", async () => {
    const stamp = Date.now();
    const googleProfile: GoogleUserProfile = {
      ...profile,
      sub: `google-sub-${stamp}`,
      email: `oauth-${stamp}@example.com`,
    };

    const first = await linkGoogleUser(db, googleProfile);
    expect(first).toMatchObject({ isNewUser: true });

    const rows = await db
      .select()
      .from(oauthAccounts)
      .where(eq(oauthAccounts.providerAccountId, googleProfile.sub));
    expect(rows).toHaveLength(1);

    const second = await linkGoogleUser(db, googleProfile);
    expect(second).toMatchObject({ isNewUser: false });
  });

  const googleProfile = (email: string): GoogleUserProfile => ({
    ...profile,
    sub: `google-sub-${randomUUID()}`,
    email,
  });
  const linksOf = (userId: string) =>
    db.select().from(oauthAccounts).where(eq(oauthAccounts.userId, userId));
  async function verifiedAt(userId: string) {
    const [row] = await db
      .select({ emailVerifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.id, userId));
    return row!.emailVerifiedAt;
  }

  it("does not link Google to an account whose email was never verified", async () => {
    const email = `typed-${randomUUID()}@example.com`;
    const passkeyUserId = await signUpWithPasskey(email);

    const result = await linkGoogleUser(db, googleProfile(email));

    expect(result).toBe("account_exists");
    expect(await linksOf(passkeyUserId)).toHaveLength(0);
    expect(await verifiedAt(passkeyUserId)).toBeNull();
  });

  it("does not link Google to a password account either", async () => {
    const email = `password-${randomUUID()}@example.com`;
    const user = await registerUser(db, {
      email,
      password: "a-long-password",
      fullName: "Password Member",
      acceptCgu: true,
    });
    if (typeof user === "string") throw new Error(user);

    expect(await linkGoogleUser(db, googleProfile(email))).toBe("account_exists");
    expect(await linksOf(user.userId)).toHaveLength(0);
  });

  it("still links by email once the address is proven", async () => {
    const email = `proven-${randomUUID()}@example.com`;
    const first = await linkGoogleUser(db, googleProfile(email));
    if (typeof first === "string") throw new Error(first);
    expect(await verifiedAt(first.userId)).toBeInstanceOf(Date);

    // Another Google account that holds the same address today.
    const second = await linkGoogleUser(db, googleProfile(email));
    expect(second).toMatchObject({ userId: first.userId, isNewUser: false });
    expect(await linksOf(first.userId)).toHaveLength(2);
  });

  it("signs in a passkey member who connected Google from their profile", async () => {
    const email = `mine-${randomUUID()}@example.com`;
    const userId = await signUpWithPasskey(email);
    const google = googleProfile(email);

    expect(await connectGoogleAccount(db, userId, google)).toBe("linked");
    expect(await verifiedAt(userId)).toBeInstanceOf(Date);
    expect(await linkGoogleUser(db, google)).toMatchObject({ userId, isNewUser: false });
    // Asking twice changes nothing.
    expect(await connectGoogleAccount(db, userId, google)).toBe("linked");
    expect(await linksOf(userId)).toHaveLength(1);
  });

  it("connects a Google account with another address without proving the first", async () => {
    const userId = await signUpWithPasskey(`typed-${randomUUID()}@example.com`);
    const google = googleProfile(`other-${randomUUID()}@example.com`);

    expect(await connectGoogleAccount(db, userId, google)).toBe("linked");
    expect(await verifiedAt(userId)).toBeNull();
    expect(await linkGoogleUser(db, google)).toMatchObject({ userId });
  });

  it("keeps one member per Google account, and one Google account per member", async () => {
    const google = googleProfile(`owner-${randomUUID()}@example.com`);
    const owner = await linkGoogleUser(db, google);
    if (typeof owner === "string") throw new Error(owner);
    const other = await signUpWithPasskey(`other-${randomUUID()}@example.com`);

    expect(await connectGoogleAccount(db, other, google)).toBe("already_linked");
    expect(await linksOf(other)).toHaveLength(0);
    expect(
      await connectGoogleAccount(
        db,
        owner.userId,
        googleProfile(`second-${randomUUID()}@example.com`),
      ),
    ).toBe("failed");
    expect(await linksOf(owner.userId)).toHaveLength(1);
  });
});
