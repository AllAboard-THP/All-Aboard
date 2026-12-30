import type { FastifyInstance, FastifyRequest } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import type { UpdateHelpRequestResponse } from "@allaboard/types";

import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { helpRequests, responses } from "../db/schema.js";
import { enqueueHelpRequestSummary } from "../intuition/outbox.js";
import { getJwtUser, resolveAuthenticatedUser } from "../lib/auth-helpers.js";
import { loadHelpRequestRow } from "../lib/help-request-query.js";
import { rowToHelpRequest } from "../lib/mappers.js";
import { setHelpfulResponseBodySchema } from "../lib/schemas.js";
import { notifyHelpful } from "../services/help-request-push.js";

type Refusal = { status: 401 | 403 | 404; error: string };

/** The request, for its author only: nobody else can say what helped them. */
async function loadOwnRequest(db: AppDatabase, request: FastifyRequest) {
  const jwtUser = getJwtUser(request);
  const viewer = await resolveAuthenticatedUser(db, jwtUser.sub, jwtUser.role);
  if (!viewer) return { refused: { status: 401, error: "unauthorized" } as Refusal };
  const { id } = request.params as { id: string };
  const loaded = isUuid(id) ? await loadHelpRequestRow(db, id) : null;
  if (!loaded || loaded.helpRequest.deletedAt) {
    return { refused: { status: 404, error: "not_found" } as Refusal };
  }
  if (loaded.helpRequest.authorId !== viewer.id) {
    return { refused: { status: 403, error: "forbidden" } as Refusal };
  }
  return { viewer, helpRequest: loaded.helpRequest };
}

/** "This reply helped me" (Docs/product/help-requests.md): one reply per request. */
export function registerHelpfulResponseRoutes(app: FastifyInstance, db: AppDatabase | null) {
  app.put(
    "/help-requests/:id/helpful-response",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UpdateHelpRequestResponse | void> => {
      if (!db) return reply.code(503).send({ error: "database_unavailable" });
      const parsed = setHelpfulResponseBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const own = await loadOwnRequest(db, request);
      if (own.refused) return reply.code(own.refused.status).send({ error: own.refused.error });
      const { viewer, helpRequest } = own;

      const [response] = await db
        .select()
        .from(responses)
        .where(
          and(
            eq(responses.id, parsed.data.responseId),
            eq(responses.helpRequestId, helpRequest.id),
            // The author cannot read a reply under moderation.
            eq(responses.flaggedForModeration, false),
          ),
        )
        .limit(1);
      if (!response) return reply.code(404).send({ error: "response_not_found" });
      if (response.authorId === viewer.id) return reply.code(400).send({ error: "own_response" });

      // Saying it twice changes nothing.
      if (
        helpRequest.helpfulResponseId !== response.id ||
        helpRequest.status !== "resolved"
      ) {
        await db
          .update(helpRequests)
          .set({ helpfulResponseId: response.id, status: "resolved", updatedAt: new Date() })
          .where(and(eq(helpRequests.id, helpRequest.id), isNull(helpRequests.deletedAt)));
        await enqueueHelpRequestSummary(db, helpRequest.id);
        // Web push to who replied. Never blocks the reply, never throws.
        void notifyHelpful(db, response);
      }

      const reloaded = await loadHelpRequestRow(db, helpRequest.id);
      return { item: rowToHelpRequest(reloaded!.helpRequest, reloaded!.subject) };
    },
  );

  app.delete(
    "/help-requests/:id/helpful-response",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      if (!db) return reply.code(503).send({ error: "database_unavailable" });
      const own = await loadOwnRequest(db, request);
      if (own.refused) return reply.code(own.refused.status).send({ error: own.refused.error });
      const { helpRequest } = own;
      if (helpRequest.helpfulResponseId) {
        await db
          .update(helpRequests)
          .set({ helpfulResponseId: null, updatedAt: new Date() })
          .where(eq(helpRequests.id, helpRequest.id));
        await enqueueHelpRequestSummary(db, helpRequest.id);
      }
      void reply.code(204);
      return;
    },
  );
}
