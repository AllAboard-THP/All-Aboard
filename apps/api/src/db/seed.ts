import { eq } from "drizzle-orm";
import { hashPassword } from "../auth/password.js";
import type { AppDatabase } from "./client.js";
import { oauthAccounts, skills, subjects, users } from "./schema.js";
import {
  demoMentorSubjectLinks,
  demoSeedUsers,
  extraSeedSubjects,
} from "./seed-demo-data.js";
import { seedDemoContent, seedMentorSubjects } from "./seed-demo.js";

export type SeedUserSpec = {
  email: string;
  role: "student" | "mentor" | "admin";
  password: string;
  fullName?: string;
  headline?: string;
  bio?: string;
  avatarUrl?: string;
  educationLevel?: string;
  certificationTags?: string[];
  /** Defaults to true. False leaves the CGU gate pending (onboarding demo). */
  cguAccepted?: boolean;
  notifyOnComment?: boolean;
  notifyOnMessage?: boolean;
  /** No password hash: the account can only sign in through OAuth. */
  passwordless?: boolean;
  /** Fake Google subject linked in oauth_accounts (admin / profile display only). */
  googleSubject?: string;
};

export type SeedSubjectSpec = {
  name: string;
  slug: string;
  icon: string;
  accentColor: string;
  description?: string;
};

/** Catalogue subjects aligné thp-final / explore. */
export function defaultSeedSubjects(): SeedSubjectSpec[] {
  return [
    {
      name: "JavaScript",
      slug: "javascript",
      icon: "js",
      accentColor: "#f7df1e",
      description: "Langage du web côté client et Node.js",
    },
    {
      name: "Ruby",
      slug: "ruby",
      icon: "gem",
      accentColor: "#cc342d",
      description: "Langage orienté objet, base de Rails",
    },
    {
      name: "Rails",
      slug: "rails",
      icon: "train",
      accentColor: "#d30001",
      description: "Framework web Ruby",
    },
    {
      name: "React",
      slug: "react",
      icon: "atom",
      accentColor: "#61dafb",
      description: "Bibliothèque UI composants",
    },
    {
      name: "HTML & CSS",
      slug: "html-css",
      icon: "code",
      accentColor: "#e34c26",
      description: "Structure et style des pages web",
    },
    ...extraSeedSubjects(),
  ];
}

function resolveSeedPassword(): string {
  return (
    process.env.DEV_SEED_PASSWORD?.trim() ??
    process.env.MVP_LOGIN_PASSWORD?.trim() ??
    ""
  );
}

/** Comptes dev/CI documentés — mots de passe via env, jamais en repo. */
export function defaultSeedUsers(): SeedUserSpec[] {
  const password = resolveSeedPassword();
  if (!password) return [];
  return [
    {
      email: "bob@dev.local",
      role: "student",
      password,
      fullName: "Bob Dev",
      headline: "Étudiant THP — Full-stack en formation",
      educationLevel: "Bootcamp THP",
      bio: "J'apprends Rails, React et l'écosystème Node. Je pose surtout des questions sur les migrations API et le monorepo.",
      avatarUrl:
        "https://images.unsplash.com/photo-1527983851525-d7758846f900?w=100&h=100&fit=crop",
    },
    {
      email: "alice@dev.local",
      role: "mentor",
      password,
      fullName: "Alice Mentor",
      headline: "Lead dev — Mentor React, TypeScript & Rails",
      educationLevel: "Master Informatique",
      bio: "Mentor sur All-Aboard depuis le MVP. J'aide sur React, TypeScript, Rails et l'architecture BFF/API.",
      avatarUrl:
        "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=100&h=100&fit=crop",
      certificationTags: ["react", "typescript", "rails", "javascript"],
      googleSubject: "seed-google-alice-000000000001",
    },
    {
      email: "admin@dev.local",
      role: "admin",
      password,
      fullName: "Admin Dev",
      headline: "Administrateur plateforme",
      educationLevel: "N/A",
      bio: "Compte admin pour modération, gestion utilisateurs et matières.",
      avatarUrl:
        "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&h=100&fit=crop",
    },
  ];
}

export type SeedSkillSpec = {
  slug: string;
  label: string;
};

/** Starter skill catalogue for peer +1s (ADR 0009). */
export function defaultSeedSkills(): SeedSkillSpec[] {
  return [
    { slug: "ruby-on-rails", label: "Ruby on Rails" },
    { slug: "ruby", label: "Ruby" },
    { slug: "javascript", label: "JavaScript" },
    { slug: "typescript", label: "TypeScript" },
    { slug: "react", label: "React" },
    { slug: "nodejs", label: "Node.js" },
    { slug: "python", label: "Python" },
    { slug: "sql", label: "SQL" },
    { slug: "docker", label: "Docker" },
    { slug: "git", label: "Git" },
  ];
}

/** Personas démo supplémentaires (même mot de passe que bob/alice). */
export function allDemoSeedUsers(password: string): SeedUserSpec[] {
  return demoSeedUsers().map((user) => ({
    ...user,
    password,
  }));
}

export async function seedSubjects(
  db: AppDatabase,
  specs: SeedSubjectSpec[],
): Promise<void> {
  for (const spec of specs) {
    const existing = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(eq(subjects.slug, spec.slug))
      .limit(1);
    if (existing.length > 0) {
      await db
        .update(subjects)
        .set({
          name: spec.name,
          icon: spec.icon,
          accentColor: spec.accentColor,
          description: spec.description,
          updatedAt: new Date(),
        })
        .where(eq(subjects.slug, spec.slug));
    } else {
      await db.insert(subjects).values({
        name: spec.name,
        slug: spec.slug,
        icon: spec.icon,
        accentColor: spec.accentColor,
        description: spec.description,
      });
    }
  }
}

/** Insert missing skills only: labels are frozen once created (atom bytes). */
export async function seedSkills(
  db: AppDatabase,
  specs: SeedSkillSpec[],
): Promise<void> {
  if (specs.length === 0) return;
  await db
    .insert(skills)
    .values(specs.map((spec) => ({ slug: spec.slug, label: spec.label })))
    .onConflictDoNothing({ target: skills.slug });
}

export async function seedUsers(db: AppDatabase, specs: SeedUserSpec[]): Promise<void> {
  const cguAcceptedAt = new Date();
  for (const spec of specs) {
    const passwordHash = spec.passwordless
      ? null
      : await hashPassword(spec.password);
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, spec.email))
      .limit(1);
    const certificationTags = spec.certificationTags ?? [];
    const fullName = spec.fullName?.trim() || null;
    const profileFields = {
      passwordHash,
      // A linked Google account proves the address, as in a real sign-in.
      emailVerifiedAt: spec.googleSubject ? cguAcceptedAt : null,
      role: spec.role,
      certificationTags,
      fullName,
      headline: spec.headline?.trim() || null,
      bio: spec.bio?.trim() || null,
      avatarUrl: spec.avatarUrl?.trim() || null,
      educationLevel: spec.educationLevel?.trim() || null,
      cguAcceptedAt: spec.cguAccepted === false ? null : cguAcceptedAt,
      notifyOnComment: spec.notifyOnComment ?? true,
      notifyOnMessage: spec.notifyOnMessage ?? true,
      updatedAt: new Date(),
    };
    if (existing.length > 0) {
      await db
        .update(users)
        .set(profileFields)
        .where(eq(users.email, spec.email));
    } else {
      await db.insert(users).values({
        email: spec.email,
        ...profileFields,
      });
    }

    if (spec.googleSubject) {
      const [user] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, spec.email))
        .limit(1);
      if (user) {
        await db
          .insert(oauthAccounts)
          .values({
            userId: user.id,
            provider: "google",
            providerAccountId: spec.googleSubject,
            email: spec.email,
          })
          .onConflictDoNothing();
      }
    }
  }
}

/** @deprecated Use seedMentorSubjects — kept for tests. */
export async function seedMentorSubjectsForAlice(
  db: AppDatabase,
): Promise<void> {
  await seedMentorSubjects(db, demoMentorSubjectLinks());
}

export async function runSeedIfConfigured(db: AppDatabase | null): Promise<void> {
  if (!db) return;

  const subjectSpecs = defaultSeedSubjects();
  await seedSubjects(db, subjectSpecs);
  console.log(`api: seeded ${subjectSpecs.length} subject(s)`);

  const skillSpecs = defaultSeedSkills();
  await seedSkills(db, skillSpecs);
  console.log(`api: seeded ${skillSpecs.length} skill(s)`);

  const password = resolveSeedPassword();
  if (!password) {
    console.warn(
      "api: DEV_SEED_PASSWORD or MVP_LOGIN_PASSWORD unset — skipping user/demo seed",
    );
    return;
  }

  const coreUsers = defaultSeedUsers();
  const demoUsers = allDemoSeedUsers(password);
  const allUsers = [...coreUsers, ...demoUsers];
  await seedUsers(db, allUsers);
  console.log(`api: seeded ${allUsers.length} user(s)`);

  await seedMentorSubjects(db, demoMentorSubjectLinks());
  await seedDemoContent(db);
}

export async function runFullSeed(db: AppDatabase): Promise<void> {
  await runSeedIfConfigured(db);
}
