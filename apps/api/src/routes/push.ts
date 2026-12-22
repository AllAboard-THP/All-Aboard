import type { FastifyInstance } from "fastify";
import type { PushConfigResponse } from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { getJwtUser } from "../lib/auth-helpers.js";
import {
  deletePushSubscription,
  pushSubscriptionBodySchema,
  pushUnsubscribeBodySchema,
  readPushConfig,
  savePushSubscription,
} from "../services/push.js";
import { loadUserFromJwtSub } from "../services/user-profile.js";

/** #241 lot 3 — web push: public key, and the viewer's browser subscriptions. */
export function registerPushRoutes(app: FastifyInstance, db: AppDatabase | null) {
  app.get("/push/config", async (): Promise<PushConfigResponse> => {
    const config = readPushConfig();
    return config ? { enabled: true, publicKey: config.publicKey } : { enabled: false };
  });

  app.post(
    "/me/push-subscriptions",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      if (!db) return reply.code(503).send({ error: "database_unavailable" });
      if (!readPushConfig()) return reply.code(503).send({ error: "push_disabled" });
      const viewer = await loadUserFromJwtSub(db, getJwtUser(request).sub);
      if (!viewer) return reply.code(404).send({ error: "user_not_found" });
      const parsed = pushSubscriptionBodySchema.safeParse(request.body);
      if (!parsed.success) {
        const notAllowed = parsed.error.issues.some((i) => i.message === "push_endpoint_not_allowed");
        return reply
          .code(400)
          .send({ error: notAllowed ? "push_endpoint_not_allowed" : "invalid_body" });
      }
      await savePushSubscription(db, viewer.id, parsed.data, request.headers["user-agent"]);
      return reply.code(201).send({ ok: true });
    },
  );

  app.delete(
    "/me/push-subscriptions",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      if (!db) return reply.code(503).send({ error: "database_unavailable" });
      const viewer = await loadUserFromJwtSub(db, getJwtUser(request).sub);
      if (!viewer) return reply.code(404).send({ error: "user_not_found" });
      const parsed = pushUnsubscribeBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      await deletePushSubscription(db, viewer.id, parsed.data.endpoint);
      return reply.code(204).send();
    },
  );
}
