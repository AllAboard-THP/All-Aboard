import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type {
  ApproveMemberSessionKeyResponse,
  CreateMemberSessionKeyResponse,
  MemberAccountResponse,
  MemberAccountSummary,
  MemberSessionKeyListResponse,
  MemberSigningAssertion,
  MemberSigningSummary,
  PrepareMemberOperationResponse,
  RevokeMemberSessionKeyResponse,
  SubmitMemberOperationResponse,
} from "@allaboard/types";
import { webauthnOrigins, webauthnRpId, isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import {
  ensureMemberAccount,
  listMemberAccounts,
  type MemberAccountRow,
} from "../intuition/member-accounts/accounts.js";
import { memberSigningSummary } from "../intuition/member-accounts/attestations.js";
import { getMemberAccountsInfra } from "../intuition/member-accounts/index.js";
import {
  approveSessionKey,
  createSessionKey,
  listSessionKeys,
  revokeSessionKey,
  type SessionKeyDeps,
} from "../intuition/member-accounts/session-keys.js";
import {
  MemberSigningError,
  prepareMemberOperation,
  submitMemberOperation,
  type SubmitBody,
} from "../intuition/member-accounts/signing.js";
import { getJwtUser, resolveAuthenticatedUser } from "../lib/auth-helpers.js";
import {
  createSessionKeyBodySchema,
  memberSigningAssertionSchema,
  prepareMemberOperationBodySchema,
  submitMemberOperationBodySchema,
} from "../lib/schemas.js";

/** Signing dependencies, or null while the bundler and paymaster are off. */
export type MemberSigningDepsFactory = (db: AppDatabase) => Omit<SessionKeyDeps, "db"> | null;

export const defaultMemberSigningDeps: MemberSigningDepsFactory = () => {
  const infra = getMemberAccountsInfra();
  if (!infra) return null;
  return {
    chain: infra.chain,
    bundler: infra.bundler,
    paymaster: infra.paymaster,
    monitor: infra.monitor,
    chainId: infra.config.chainId,
    multiVaultAddress: infra.config.multiVaultAddress,
    depositCapWei: infra.config.attestationDepositWei,
    quota: infra.config.sessionKeyQuota,
    rpId: webauthnRpId(),
    origins: webauthnOrigins(),
  };
};

function signingError(request: FastifyRequest, reply: FastifyReply, err: unknown) {
  if (err instanceof MemberSigningError) {
    if (err.code === "bundler_rejected") {
      request.log.warn({ err: err.message }, "member signing: bundler rejected");
    }
    return reply.code(err.status).send({ error: err.code });
  }
  request.log.warn({ err }, "member signing failed");
  return reply.code(502).send({ error: "member_signing_failed" });
}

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
  signingDeps: MemberSigningDepsFactory = defaultMemberSigningDeps,
) {
  async function viewerId(request: FastifyRequest, reply: FastifyReply): Promise<string | null> {
    if (!db) {
      void reply.code(503).send({ error: "database_unavailable" });
      return null;
    }
    const jwtUser = getJwtUser(request);
    const viewer = await resolveAuthenticatedUser(db, jwtUser.sub, jwtUser.role);
    if (!viewer) {
      void reply.code(401).send({ error: "unauthorized" });
      return null;
    }
    return viewer.id;
  }

  /** What the member still has to sign on Intuition (ADR 0011 §3). */
  app.get(
    "/me/member-signing",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MemberSigningSummary | void> => {
      const userId = await viewerId(request, reply);
      if (!userId || !db) return;
      return { enabled: signingDeps(db) !== null, ...(await memberSigningSummary(db, userId)) };
    },
  );

  /**
   * Builds the operation that signs the pending rows, before the member
   * clicks: the click then only calls WebAuthn (Safari user gesture).
   */
  app.post(
    "/me/member-signing/prepare",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<PrepareMemberOperationResponse | void> => {
      const userId = await viewerId(request, reply);
      if (!userId || !db) return;
      const parsed = prepareMemberOperationBodySchema.safeParse(request.body ?? {});
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const deps = signingDeps(db);
      if (!deps) return reply.code(503).send({ error: "member_signing_unavailable" });
      try {
        return await prepareMemberOperation({ ...deps, db }, userId, parsed.data);
      } catch (err) {
        request.log.warn({ err }, "member signing: prepare failed");
        return reply.code(502).send({ error: "member_signing_failed" });
      }
    },
  );

  app.post(
    "/me/member-signing/operations/:id/submit",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<SubmitMemberOperationResponse | void> => {
      const userId = await viewerId(request, reply);
      if (!userId || !db) return;
      const { id } = request.params as { id: string };
      if (!isUuid(id)) return reply.code(404).send({ error: "operation_not_found" });
      const parsed = submitMemberOperationBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const deps = signingDeps(db);
      if (!deps) return reply.code(503).send({ error: "member_signing_unavailable" });
      try {
        return await submitMemberOperation({ ...deps, db }, userId, id, parsed.data as SubmitBody);
      } catch (err) {
        return signingError(request, reply, err);
      }
    },
  );

  /** Devices allowed to sign without a prompt (ADR 0011 §3a). */
  app.get(
    "/me/session-keys",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MemberSessionKeyListResponse | void> => {
      const userId = await viewerId(request, reply);
      if (!userId || !db) return;
      return listSessionKeys({ db }, userId);
    },
  );

  /** Registers this device's key (address only); returns the hash to approve with the passkey. */
  app.post(
    "/me/session-keys",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<CreateMemberSessionKeyResponse | void> => {
      const userId = await viewerId(request, reply);
      if (!userId || !db) return;
      const parsed = createSessionKeyBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const deps = signingDeps(db);
      if (!deps) return reply.code(503).send({ error: "member_signing_unavailable" });
      try {
        const created = await createSessionKey({ ...deps, db }, userId, parsed.data);
        void reply.code(201);
        return created;
      } catch (err) {
        return signingError(request, reply, err);
      }
    },
  );

  app.post(
    "/me/session-keys/:id/approve",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ApproveMemberSessionKeyResponse | void> => {
      const userId = await viewerId(request, reply);
      if (!userId || !db) return;
      const { id } = request.params as { id: string };
      if (!isUuid(id)) return reply.code(404).send({ error: "session_key_not_found" });
      const parsed = memberSigningAssertionSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const deps = signingDeps(db);
      if (!deps) return reply.code(503).send({ error: "member_signing_unavailable" });
      try {
        return await approveSessionKey(
          { ...deps, db },
          userId,
          id,
          parsed.data as MemberSigningAssertion,
        );
      } catch (err) {
        return signingError(request, reply, err);
      }
    },
  );

  /** Removes a device: at once if never installed, else an operation for the passkey to sign. */
  app.post(
    "/me/session-keys/:id/revoke",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<RevokeMemberSessionKeyResponse | void> => {
      const userId = await viewerId(request, reply);
      if (!userId || !db) return;
      const { id } = request.params as { id: string };
      if (!isUuid(id)) return reply.code(404).send({ error: "session_key_not_found" });
      const deps = signingDeps(db);
      if (!deps) return reply.code(503).send({ error: "member_signing_unavailable" });
      try {
        return await revokeSessionKey({ ...deps, db }, userId, id);
      } catch (err) {
        return signingError(request, reply, err);
      }
    },
  );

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
