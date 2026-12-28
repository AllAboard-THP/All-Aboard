/** Changes of a project's team and spots, decided one after the other. */
import type { FastifyReply } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { projects } from "../db/schema.js";
import type { ProjectRow } from "./projects-query.js";

export type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

/** Ends the transaction with an API error. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

/**
 * Runs a change on a locked project row, so that seats, answers and +1s
 * (`PUT /projects/:id/vote`) are decided one after the other. False when the
 * change was refused, with the reply already sent.
 */
export async function changeProject(
  db: AppDatabase,
  projectId: string,
  reply: FastifyReply,
  change: (tx: Tx, project: ProjectRow) => Promise<void>,
): Promise<boolean> {
  try {
    await db.transaction(async (tx) => {
      const [project] =
        isUuid(projectId) ?
          await tx
            .select()
            .from(projects)
            .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
            .for("update")
        : [];
      if (!project) throw new Refusal(404, "project_not_found");
      await change(tx, project);
    });
    return true;
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    void reply.code(error.status).send({ error: error.code });
    return false;
  }
}
