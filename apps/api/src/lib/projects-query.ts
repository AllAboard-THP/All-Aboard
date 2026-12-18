/**
 * Read side of projects (Docs/product/projects.md): rows to API shapes, with
 * owner and skills loaded in batched queries. Deleted projects are never read.
 */
import { and, asc, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { Project, Skill } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { projects, projectSkills, skills, users } from "../db/schema.js";
import { rowToPerson } from "./missions-query.js";

export type ProjectRow = typeof projects.$inferSelect;

/** Projects with owner and skills, newest first. */
export async function loadProjects(
  db: AppDatabase,
  options: { where?: SQL; limit?: number } = {},
): Promise<Project[]> {
  const rows = await db
    .select({
      project: projects,
      owner: {
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        avatarUrl: users.avatarUrl,
      },
    })
    .from(projects)
    .innerJoin(users, eq(projects.ownerId, users.id))
    .where(and(isNull(projects.deletedAt), options.where))
    .orderBy(desc(projects.createdAt))
    .limit(options.limit ?? 100);
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.project.id);
  const skillRows = await db
    .select({ projectId: projectSkills.projectId, skill: skills })
    .from(projectSkills)
    .innerJoin(skills, eq(projectSkills.skillId, skills.id))
    .where(inArray(projectSkills.projectId, ids))
    .orderBy(asc(skills.label));
  const skillsByProject = new Map<string, Skill[]>();
  for (const row of skillRows) {
    const list = skillsByProject.get(row.projectId) ?? [];
    list.push({
      id: row.skill.id,
      slug: row.skill.slug,
      label: row.skill.label,
      active: row.skill.active,
    });
    skillsByProject.set(row.projectId, list);
  }

  return rows.map(({ project, owner }) => ({
    id: project.id,
    title: project.title,
    summary: project.summary,
    ...(project.bodyMarkdown ? { bodyMarkdown: project.bodyMarkdown } : {}),
    ...(project.githubRepoUrl ? { githubRepoUrl: project.githubRepoUrl } : {}),
    ...(project.readmeImportedAt
      ? { readmeImportedAt: project.readmeImportedAt.toISOString() }
      : {}),
    skills: skillsByProject.get(project.id) ?? [],
    owner: rowToPerson(owner),
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  }));
}

export async function loadProject(db: AppDatabase, id: string): Promise<Project | null> {
  const [item] = await loadProjects(db, { where: eq(projects.id, id), limit: 1 });
  return item ?? null;
}
