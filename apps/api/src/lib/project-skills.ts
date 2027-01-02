import { and, asc, eq, inArray } from "drizzle-orm";
import type { Skill } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { projectSkills, skills } from "../db/schema.js";

type Reader = Pick<AppDatabase, "select">;

/** Skills of each project, by label. */
export async function loadSkillsByProject(
  db: Reader,
  projectIds: string[],
): Promise<Map<string, Skill[]>> {
  const byProject = new Map<string, Skill[]>();
  if (projectIds.length === 0) return byProject;
  const rows = await db
    .select({ projectId: projectSkills.projectId, skill: skills })
    .from(projectSkills)
    .innerJoin(skills, eq(projectSkills.skillId, skills.id))
    .where(inArray(projectSkills.projectId, projectIds))
    .orderBy(asc(skills.label));
  for (const { projectId, skill } of rows) {
    const list = byProject.get(projectId) ?? [];
    list.push({ id: skill.id, slug: skill.slug, label: skill.label, active: skill.active });
    byProject.set(projectId, list);
  }
  return byProject;
}

/** Whether every id is one of the project's skills. */
export async function areProjectSkills(
  db: Reader,
  projectId: string,
  skillIds: string[],
): Promise<boolean> {
  if (skillIds.length === 0) return true;
  const rows = await db
    .select({ skillId: projectSkills.skillId })
    .from(projectSkills)
    .where(and(eq(projectSkills.projectId, projectId), inArray(projectSkills.skillId, skillIds)));
  return rows.length === skillIds.length;
}
