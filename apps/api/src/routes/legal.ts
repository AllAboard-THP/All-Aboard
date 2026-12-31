import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AcceptLegalResponse } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { users } from "../db/schema.js";
import { getJwtUser } from "../lib/auth-helpers.js";
import { loadUserFromJwtSub } from "../services/user-profile.js";

/** `searchable`: the form said that members can find them by name or skill (member-search.md). */
const acceptLegalBodySchema = z.object({ searchable: z.boolean().optional() }).nullish();

export function registerLegalRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
) {
  app.post(
    "/legal/accept",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<AcceptLegalResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }

      const parsed = acceptLegalBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }

      const jwtUser = getJwtUser(request);
      const row = await loadUserFromJwtSub(db, jwtUser.sub);
      if (!row) {
        return reply.code(404).send({ error: "user_not_found" });
      }

      const now = new Date();
      await db
        .update(users)
        .set({
          cguAcceptedAt: now,
          updatedAt: now,
          // An answer already given stays.
          searchable: row.searchable ?? parsed.data?.searchable ?? null,
        })
        .where(eq(users.id, row.id));

      return { ok: true as const, cguAcceptedAt: now.toISOString() };
    },
  );
}
