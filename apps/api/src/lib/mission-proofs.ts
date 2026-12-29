/**
 * Proofs next to an application (Docs/product/missions.md, slice 4): what the
 * profile already shows, for the skills a mission wants. Facts only. No score,
 * no rank, and sources are never added together.
 */
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { MissionProofs, Skill } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  certifications,
  experienceCertifications,
  missions,
  missionSkills,
  projectContributors,
  projects,
  projectSkills,
  users,
} from "../db/schema.js";
import { rowToPerson } from "./missions-query.js";
import { loadVouchers } from "./project-team-votes.js";
import { loadRepoProofs } from "./repo-proofs.js";

const MISSIONS_SHOWN = 3;
const PROJECTS_SHOWN = 3;

export type ProofsRequest = {
  /** Never its own proof: a participant already validated on it learns nothing here. */
  missionId: string;
  memberId: string;
  skills: Skill[];
};

function groupBy<T>(rows: T[], keyOf: (row: T) => string): (key: string) => T[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return (key) => groups.get(key) ?? [];
}

/** One answer per request, in order. As many queries for one applicant as for five hundred. */
export async function loadMissionProofs(
  db: AppDatabase,
  requests: ProofsRequest[],
): Promise<MissionProofs[]> {
  if (requests.length === 0) return [];
  const memberIds = [...new Set(requests.map((one) => one.memberId))];
  const skillIds = [...new Set(requests.flatMap((one) => one.skills.map((skill) => skill.id)))];

  const [peerRows, vouchers, validations, owned, contributed] = await Promise.all([
    skillIds.length === 0 ?
      []
    : db
        .select({
          memberId: certifications.recipientId,
          skillId: certifications.skillId,
          attesterId: certifications.attesterId,
        })
        .from(certifications)
        .where(
          and(
            inArray(certifications.recipientId, memberIds),
            inArray(certifications.skillId, skillIds),
            isNull(certifications.revokedAt),
          ),
        ),
    loadVouchers(db, memberIds, skillIds),
    db
      .select({
        memberId: experienceCertifications.recipientId,
        validatedAt: experienceCertifications.createdAt,
        missionId: missions.id,
        title: missions.title,
        hiddenAt: missions.hiddenAt,
        author: {
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          avatarUrl: users.avatarUrl,
        },
      })
      .from(experienceCertifications)
      .innerJoin(missions, eq(experienceCertifications.missionId, missions.id))
      .innerJoin(users, eq(experienceCertifications.attesterId, users.id))
      .where(
        and(
          inArray(experienceCertifications.recipientId, memberIds),
          isNull(experienceCertifications.revokedAt),
        ),
      )
      .orderBy(desc(experienceCertifications.createdAt)),
    db
      .select({
        memberId: projects.ownerId,
        id: projects.id,
        title: projects.title,
        createdAt: projects.createdAt,
      })
      .from(projects)
      .where(and(inArray(projects.ownerId, memberIds), isNull(projects.deletedAt))),
    db
      .select({
        memberId: projectContributors.userId,
        id: projects.id,
        title: projects.title,
        createdAt: projects.createdAt,
      })
      .from(projectContributors)
      .innerJoin(projects, eq(projectContributors.projectId, projects.id))
      .where(
        and(
          inArray(projectContributors.userId, memberIds),
          eq(projectContributors.status, "accepted"),
          // Joined through a spot and not credited yet: not theirs to show.
          isNotNull(projectContributors.confirmedAt),
          isNull(projects.deletedAt),
        ),
      ),
  ]);
  const memberProjects = [...owned, ...contributed];
  const missionIds = [...new Set(validations.map((row) => row.missionId))];
  const projectIds = [...new Set(memberProjects.map((row) => row.id))];

  const [wantedByMissions, usedByProjects, repoProofs] = await Promise.all([
    missionIds.length === 0 || skillIds.length === 0 ?
      []
    : db
        .select()
        .from(missionSkills)
        .where(
          and(
            inArray(missionSkills.missionId, missionIds),
            inArray(missionSkills.skillId, skillIds),
          ),
        ),
    projectIds.length === 0 || skillIds.length === 0 ?
      []
    : db
        .select()
        .from(projectSkills)
        .where(
          and(
            inArray(projectSkills.projectId, projectIds),
            inArray(projectSkills.skillId, skillIds),
          ),
        ),
    loadRepoProofs(db, projectIds),
  ]);

  const peersOf = groupBy(peerRows, (row) => row.memberId);
  const vouchersOf = groupBy(vouchers, (row) => row.userId);
  const validationsOf = groupBy(validations, (row) => row.memberId);
  const projectsOf = groupBy(memberProjects, (row) => row.memberId);
  const missionWants = groupBy(wantedByMissions, (row) => row.missionId);
  const projectUses = groupBy(usedByProjects, (row) => row.projectId);

  return requests.map(({ missionId, memberId, skills }) => {
    const wanted = new Set(skills.map((skill) => skill.id));
    const peers = peersOf(memberId).filter((row) => wanted.has(row.skillId));
    const validated = validationsOf(memberId).filter((row) => row.missionId !== missionId);
    const count = <T extends { skillId: string }>(rows: T[], skillId: string) =>
      rows.filter((row) => row.skillId === skillId).length;

    const matching = projectsOf(memberId)
      .map((project) => ({
        ...project,
        matches: projectUses(project.id).filter((row) => wanted.has(row.skillId)).length,
      }))
      .filter((project) => wanted.size === 0 || project.matches > 0)
      .sort(
        (a, b) => b.matches - a.matches || b.createdAt.getTime() - a.createdAt.getTime(),
      );

    return {
      skills: skills.map((skill) => ({
        skill,
        peers: count(peers, skill.id),
        projectVoters: count(vouchersOf(memberId), skill.id),
        missions: validated.filter((row) =>
          missionWants(row.missionId).some((one) => one.skillId === skill.id),
        ).length,
      })),
      skillsWithPeers: new Set(peers.map((row) => row.skillId)).size,
      peers: new Set(peers.map((row) => row.attesterId)).size,
      missions: {
        total: validated.length,
        latest: validated.slice(0, MISSIONS_SHOWN).map((row) => {
          const said = {
            author: rowToPerson(row.author),
            validatedAt: row.validatedAt.toISOString(),
          };
          return row.hiddenAt ?
              { hidden: true as const, ...said }
            : { id: row.missionId, title: row.title, ...said };
        }),
      },
      projects: {
        total: matching.length,
        best: matching.slice(0, PROJECTS_SHOWN).map((project) => ({
          id: project.id,
          title: project.title,
          ...repoProofs.of(project.id, memberId),
        })),
      },
    };
  });
}
