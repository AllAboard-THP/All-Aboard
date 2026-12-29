import { and, eq, isNull } from "drizzle-orm";
import type { GoogleLinkResult, UserRole } from "@allaboard/types";
import type { AppDatabase } from "../../db/client.js";
import { oauthAccounts, users } from "../../db/schema.js";
import {
  loadUserByEmail,
  loadUserById,
} from "../../services/user-profile.js";
import type { GoogleUserProfile } from "./google-client.js";

export const GOOGLE_OAUTH_PROVIDER = "google";

export type LinkGoogleUserResult = {
  userId: string;
  role: UserRole;
  cguAcceptedAt: Date | null;
  isNewUser: boolean;
};

export type LinkGoogleUserError =
  | "email_not_verified"
  /** The address is on an account whose member never proved that it is theirs. */
  | "account_exists"
  | "database_unavailable";

/**
 * Account of a Google sign-in: the one already linked, or a new one. An existing
 * account with the same address is only linked when that address was proven:
 * anyone can type an address at sign-up (ADR 0007).
 */
export async function linkGoogleUser(
  db: AppDatabase,
  profile: GoogleUserProfile,
): Promise<LinkGoogleUserResult | LinkGoogleUserError> {
  if (!profile.emailVerified) {
    return "email_not_verified";
  }

  const linked = await db
    .select({ userId: oauthAccounts.userId })
    .from(oauthAccounts)
    .where(
      and(
        eq(oauthAccounts.provider, GOOGLE_OAUTH_PROVIDER),
        eq(oauthAccounts.providerAccountId, profile.sub),
      ),
    )
    .limit(1);

  if (linked[0]) {
    const user = await loadUserById(db, linked[0].userId);
    if (!user) return "database_unavailable";
    return {
      userId: user.id,
      role: user.role,
      cguAcceptedAt: user.cguAcceptedAt,
      isNewUser: false,
    };
  }

  const email = profile.email.trim().toLowerCase();
  const existing = await loadUserByEmail(db, email);
  if (existing) {
    if (!existing.emailVerifiedAt) return "account_exists";
    await db.insert(oauthAccounts).values({
      userId: existing.id,
      provider: GOOGLE_OAUTH_PROVIDER,
      providerAccountId: profile.sub,
      email,
    });
    return {
      userId: existing.id,
      role: existing.role,
      cguAcceptedAt: existing.cguAcceptedAt,
      isNewUser: false,
    };
  }

  const now = new Date();
  const inserted = await db
    .insert(users)
    .values({
      email,
      emailVerifiedAt: now,
      passwordHash: null,
      role: "student",
      fullName: profile.name?.trim() || null,
      avatarUrl: profile.picture?.trim() || null,
      cguAcceptedAt: null,
      updatedAt: now,
    })
    .returning({
      id: users.id,
      role: users.role,
      cguAcceptedAt: users.cguAcceptedAt,
    });

  const row = inserted[0];
  if (!row) return "database_unavailable";

  await db.insert(oauthAccounts).values({
    userId: row.id,
    provider: GOOGLE_OAUTH_PROVIDER,
    providerAccountId: profile.sub,
    email,
  });

  return {
    userId: row.id,
    role: row.role,
    cguAcceptedAt: row.cguAcceptedAt,
    isNewUser: true,
  };
}

/** Google account linked to a member, for their profile. */
export async function readGoogleAccount(
  db: Pick<AppDatabase, "select">,
  userId: string,
) {
  const rows = await db
    .select({
      sub: oauthAccounts.providerAccountId,
      email: oauthAccounts.email,
      linkedAt: oauthAccounts.createdAt,
    })
    .from(oauthAccounts)
    .where(
      and(
        eq(oauthAccounts.provider, GOOGLE_OAUTH_PROVIDER),
        eq(oauthAccounts.userId, userId),
      ),
    )
    .orderBy(oauthAccounts.createdAt)
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Links Google to the account of a signed-in member, whatever its address. One
 * Google account per member, one member per Google account.
 */
export async function connectGoogleAccount(
  db: AppDatabase,
  userId: string,
  profile: GoogleUserProfile,
): Promise<GoogleLinkResult> {
  if (!profile.emailVerified) return "failed";
  const email = profile.email.trim().toLowerCase();

  return db.transaction(async (tx) => {
    // Two connections of the same member wait for each other.
    const [user] = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!user) return "failed";

    const current = await readGoogleAccount(tx, userId);
    if (current) return current.sub === profile.sub ? "linked" : "failed";

    const [row] = await tx
      .insert(oauthAccounts)
      .values({
        userId,
        provider: GOOGLE_OAUTH_PROVIDER,
        providerAccountId: profile.sub,
        email,
      })
      // One member per Google account: the unique index decides.
      .onConflictDoNothing()
      .returning({ id: oauthAccounts.id });
    if (!row) return "already_linked";

    if (user.email === email) {
      const now = new Date();
      await tx
        .update(users)
        .set({ emailVerifiedAt: now, updatedAt: now })
        .where(and(eq(users.id, userId), isNull(users.emailVerifiedAt)));
    }
    return "linked";
  });
}
