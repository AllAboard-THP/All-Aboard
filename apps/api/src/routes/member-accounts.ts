import type { FastifyInstance } from "fastify";
import type { MemberAccountResponse, MemberAccountSummary } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  ensureMemberAccount,
  listMemberAccounts,
  type MemberAccountRow,
} from "../intuition/member-accounts/accounts.js";
import { getJwtUser, resolveAuthenticatedUser } from "../lib/auth-helpers.js";

function summary(row: MemberAccountRow): MemberAccountSummary {
  return {
    address: row.address,
    ...(row.deployedAt ? { deployedAt: row.deployedAt.toISOString() } : {}),
    ...(row.linkTripleId ? { linkTripleId: row.linkTripleId } : {}),
    ...(row.linkTxHash ? { linkTxHash: row.linkTxHash } : {}),
    ...(row.linkedAt ? { linkedAt: row.linkedAt.toISOString() } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

export function registerMemberAccountRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
) {
  /**
   * The member's Intuition account (ADR 0011). Creates it on first read when
   * the member already has a P-256 passkey (members registered before #212).
   */
  app.get(
    "/me/member-account",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MemberAccountResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const jwtUser = getJwtUser(request);
      const viewer = await resolveAuthenticatedUser(db, jwtUser.sub, jwtUser.role);
      if (!viewer) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      const current = await ensureMemberAccount(db, viewer.id);
      const previousAccounts = (await listMemberAccounts(db, viewer.id))
        .filter((row) => row.id !== current?.id)
        .map(summary);
      if (!current) {
        return { status: "needs_passkey", previousAccounts };
      }
      return { status: "ready", account: summary(current), previousAccounts };
    },
  );
}
