import type { FastifyInstance } from "fastify";
import type { DeleteAvatarResponse, UploadAvatarResponse } from "@allaboard/types";
import { eq } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { users } from "../db/schema.js";
import { getJwtUser } from "../lib/auth-helpers.js";
import {
  AVATAR_PUBLIC_PATH,
  buildAvatarPublicUrl,
  getAvatarStorage,
  resolveAvatarPublicBaseUrl,
  userIdFromAvatarFileName,
} from "../lib/avatar-storage.js";
import { uploadAvatarBodySchema } from "../lib/schemas.js";
import { processAvatarImage } from "../services/avatar-upload.js";
import { AVATAR_MAX_BASE64_LENGTH } from "../services/avatar-upload-rules.js";
import { loadUserFromJwtSub } from "../services/user-profile.js";

/** The image in base64, and room for the rest of the JSON. */
const UPLOAD_BODY_LIMIT = AVATAR_MAX_BASE64_LENGTH + 1024;

export function registerAvatarRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
) {
  app.post(
    "/users/me/avatar",
    { preHandler: [app.authenticate], bodyLimit: UPLOAD_BODY_LIMIT },
    async (request, reply): Promise<UploadAvatarResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const publicBase = resolveAvatarPublicBaseUrl(request);
      if (!publicBase) {
        return reply.code(503).send({ error: "avatar_url_unconfigured" });
      }

      const parsed = uploadAvatarBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }

      const row = await loadUserFromJwtSub(db, getJwtUser(request).sub);
      if (!row) {
        return reply.code(404).send({ error: "user_not_found" });
      }

      let image: Buffer;
      try {
        image = await processAvatarImage(
          Buffer.from(parsed.data.imageBase64, "base64"),
        );
      } catch (error) {
        const tooSmall =
          error instanceof Error && error.message === "image_too_small";
        return reply
          .code(400)
          .send({ error: tooSmall ? "image_too_small" : "invalid_image" });
      }

      await getAvatarStorage().save(row.id, image);

      const updatedAt = new Date();
      const avatarUrl = buildAvatarPublicUrl(publicBase, row.id, updatedAt);
      await db
        .update(users)
        .set({ avatarUrl, updatedAt })
        .where(eq(users.id, row.id));

      return { avatarUrl };
    },
  );

  app.delete(
    "/users/me/avatar",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<DeleteAvatarResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }

      const row = await loadUserFromJwtSub(db, getJwtUser(request).sub);
      if (!row) {
        return reply.code(404).send({ error: "user_not_found" });
      }

      // The photo first: if that fails, the member sees it is still there.
      await getAvatarStorage().delete(row.id);
      await db
        .update(users)
        .set({ avatarUrl: null, updatedAt: new Date() })
        .where(eq(users.id, row.id));

      return { ok: true as const };
    },
  );

  app.get(`${AVATAR_PUBLIC_PATH}/:fileName`, async (request, reply) => {
    const { fileName } = request.params as { fileName: string };
    const userId = userIdFromAvatarFileName(fileName);
    const image = userId ? await getAvatarStorage().read(userId) : null;
    if (!image) {
      return reply.code(404).send({ error: "avatar_not_found" });
    }
    return reply
      .type("image/webp")
      .header("X-Content-Type-Options", "nosniff")
      // Private: a proxy must not keep serving a photo its member removed.
      .header("Cache-Control", "private, max-age=86400")
      .send(image);
  });
}
