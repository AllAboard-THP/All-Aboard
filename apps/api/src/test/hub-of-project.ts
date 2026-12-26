import { randomUUID } from "node:crypto";
import type { drizzle } from "drizzle-orm/node-postgres";
import { projectSkills, skills } from "../db/schema.js";

/**
 * Hub address that lists this project alone, through a skill of its own. Suites
 * run side by side on one database and fill the first page of `/projects`.
 */
export async function hubOfProject(
  db: ReturnType<typeof drizzle>,
  projectId: string,
): Promise<string> {
  const slug = `hub-of-${randomUUID()}`;
  const [skill] = await db
    .insert(skills)
    .values({ slug, label: slug, active: false })
    .returning({ id: skills.id });
  await db.insert(projectSkills).values({ projectId, skillId: skill!.id });
  return `/projects?skill=${slug}`;
}
