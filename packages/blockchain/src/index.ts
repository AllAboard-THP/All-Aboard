/* global URL -- WHATWG URL, available in Node and browsers. */
/**
 * Intuition graph shape for skill certifications (ADR 0009 §2).
 *
 * Pure code: no secrets, no network. Every byte below ends up in an atom id,
 * so changing one changes the ids already on-chain. Golden tests freeze them.
 */
import {
  calculateAtomId,
  calculateCounterTripleId,
  calculateTripleId,
} from "@0xintuition/ids";
import {
  attestedByAtomData,
  attestedById,
} from "@0xintuition/predicates/attestedBy";
import {
  authoredByAtomData,
  authoredById,
} from "@0xintuition/predicates/authoredBy";
import {
  contributedToAtomData,
  contributedToId,
} from "@0xintuition/predicates/contributedTo";
import { expertInAtomData, expertInId } from "@0xintuition/predicates/expertIn";
import { hasTagAtomData, hasTagId } from "@0xintuition/predicates/hasTag";
import { buildDefinedTerm } from "@0xintuition/primitives/atom";

export type Hex = `0x${string}`;

/** One atom: the exact string written on-chain and its deterministic id. */
export type AtomTerm = { data: string; id: Hex };

/** One triple: subject, predicate and object term ids, and its own id. */
export type TripleTerm = {
  subjectId: Hex;
  predicateId: Hex;
  objectId: Hex;
  id: Hex;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Objects become their JSON string, exactly as the predicate registry does. */
function atomString(data: unknown): string {
  return typeof data === "string" ? data : JSON.stringify(data);
}

function atom(data: string): AtomTerm {
  return { data, id: calculateAtomId(data) as Hex };
}

function triple(subjectId: Hex, predicateId: Hex, objectId: Hex): TripleTerm {
  return {
    subjectId,
    predicateId,
    objectId,
    id: calculateTripleId(subjectId, predicateId, objectId) as Hex,
  };
}

/**
 * Predicates from the canonical registry: `expertIn` and `attestedBy`
 * (ADR 0009 §2), `contributedTo` for missions (ADR 0010 §2), `hasTag` and
 * `authoredBy` for resources (ADR 0011 §2b).
 */
export const PREDICATES = {
  expertIn: atom(atomString(expertInAtomData)),
  attestedBy: atom(atomString(attestedByAtomData)),
  contributedTo: atom(atomString(contributedToAtomData)),
  hasTag: atom(atomString(hasTagAtomData)),
  authoredBy: atom(atomString(authoredByAtomData)),
} as const;

if (
  PREDICATES.expertIn.id !== expertInId ||
  PREDICATES.attestedBy.id !== attestedById ||
  PREDICATES.contributedTo.id !== contributedToId ||
  PREDICATES.hasTag.id !== hasTagId ||
  PREDICATES.authoredBy.id !== authoredById
) {
  throw new Error("Predicate atom bytes do not match the Intuition registry");
}

/**
 * Normalizes the web origin used in person atoms, e.g. `https://allaboard.fr`.
 * No path, query or trailing slash, so one person always gets one atom.
 */
export function normalizeProfileOrigin(origin: string): string {
  let url: URL;
  try {
    url = new URL(origin.trim());
  } catch {
    throw new Error(`Invalid profile origin: ${origin}`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`Profile origin must be http(s): ${origin}`);
  }
  if (url.pathname !== "/" || url.search || url.hash || url.username) {
    throw new Error(`Profile origin must be a bare origin: ${origin}`);
  }
  return url.origin;
}

/**
 * Person atom: the stable public profile URL `<origin>/u/<user uuid>`.
 * No name, email or avatar on-chain (ADR 0009 §2).
 */
export function personAtom(origin: string, userId: string): AtomTerm {
  if (!UUID_RE.test(userId)) {
    throw new Error(`Person atom needs a user uuid, got: ${userId}`);
  }
  return atom(`${normalizeProfileOrigin(origin)}/u/${userId.toLowerCase()}`);
}

/**
 * Skill atom: schema.org `DefinedTerm` with `name` only. The label is frozen
 * once a skill exists, because it gives these bytes.
 */
export function skillAtom(label: string): AtomTerm {
  const name = label.trim();
  if (!name) {
    throw new Error("Skill atom needs a non-empty label");
  }
  const built = buildDefinedTerm({ name });
  if (!built.success) {
    throw new Error(`Invalid skill atom for "${name}"`);
  }
  return atom(atomString(built.value.data));
}

/**
 * Mission atom: the stable public URL `<origin>/m/<mission uuid>`, nothing else.
 * No title, type or description on-chain (ADR 0010 §2).
 */
export function missionAtom(origin: string, missionId: string): AtomTerm {
  if (!UUID_RE.test(missionId)) {
    throw new Error(`Mission atom needs a mission uuid, got: ${missionId}`);
  }
  return atom(`${normalizeProfileOrigin(origin)}/m/${missionId.toLowerCase()}`);
}

/**
 * Resource atom: the stable public URL `<origin>/r/<resource uuid>`, nothing
 * else. No title or body on-chain (resource-votes.md, ADR 0011 §2b).
 */
export function resourceAtom(origin: string, resourceId: string): AtomTerm {
  if (!UUID_RE.test(resourceId)) {
    throw new Error(`Resource atom needs a resource uuid, got: ${resourceId}`);
  }
  return atom(`${normalizeProfileOrigin(origin)}/r/${resourceId.toLowerCase()}`);
}

/**
 * The tag members vote on: a +1 deposits on `(resource) hasTag (useful)`, a -1
 * on its counter vault (ADR 0011 §2b). These bytes are frozen: every
 * resource's claim shares this atom.
 */
export const USEFUL_TAG: AtomTerm = (() => {
  const built = buildDefinedTerm({
    name: "useful",
    description: "The subject is worth reading or using for its topic",
  });
  if (!built.success) throw new Error("Invalid useful tag atom");
  return atom(atomString(built.value.data));
})();

/** `(person) expertIn (skill)`: shared by every +1 on that person and skill. */
export function claimTriple(personAtomId: Hex, skillAtomId: Hex): TripleTerm {
  return triple(personAtomId, PREDICATES.expertIn.id, skillAtomId);
}

/** `(claim) attestedBy (peer)`: one +1, a triple whose subject is a triple. */
export function attestationTriple(claimId: Hex, peerAtomId: Hex): TripleTerm {
  return triple(claimId, PREDICATES.attestedBy.id, peerAtomId);
}

/** Counter vault of a triple, for signalling a withdrawal later (ADR 0009 §5). */
export function counterTripleId(tripleId: Hex): Hex {
  return calculateCounterTripleId(tripleId) as Hex;
}

export type CertificationInput = {
  /** Web origin of the environment, e.g. `https://dev.allaboard.fr`. */
  profileOrigin: string;
  recipientId: string;
  attesterId: string;
  skillLabel: string;
};

/** Every term one +1 needs, in creation order: atoms, then claim, then +1. */
export type CertificationTerms = {
  recipient: AtomTerm;
  attester: AtomTerm;
  skill: AtomTerm;
  predicates: typeof PREDICATES;
  claim: TripleTerm;
  attestation: TripleTerm;
};

export function certificationTerms(input: CertificationInput): CertificationTerms {
  if (input.recipientId.toLowerCase() === input.attesterId.toLowerCase()) {
    throw new Error("A +1 needs two different people");
  }
  const recipient = personAtom(input.profileOrigin, input.recipientId);
  const attester = personAtom(input.profileOrigin, input.attesterId);
  const skill = skillAtom(input.skillLabel);
  const claim = claimTriple(recipient.id, skill.id);
  const attestation = attestationTriple(claim.id, attester.id);
  return {
    recipient,
    attester,
    skill,
    predicates: PREDICATES,
    claim,
    attestation,
  };
}

/** Atoms of a +1, in the order the publisher creates them. */
export function certificationAtoms(terms: CertificationTerms): AtomTerm[] {
  return [
    terms.predicates.expertIn,
    terms.predicates.attestedBy,
    terms.recipient,
    terms.attester,
    terms.skill,
  ];
}

/** `(person) contributedTo (mission)`: one per participant and mission (ADR 0010 §2). */
export function experienceClaimTriple(
  personAtomId: Hex,
  missionAtomId: Hex,
): TripleTerm {
  return triple(personAtomId, PREDICATES.contributedTo.id, missionAtomId);
}

export type ExperienceInput = {
  /** Web origin of the environment, e.g. `https://dev.allaboard.fr`. */
  profileOrigin: string;
  missionId: string;
  /** The participant whose work is validated. */
  recipientId: string;
  /** The mission's author, who validates. */
  attesterId: string;
};

/** Every term one validation needs: atoms, then claim, then validation. */
export type ExperienceTerms = {
  recipient: AtomTerm;
  attester: AtomTerm;
  mission: AtomTerm;
  predicates: typeof PREDICATES;
  claim: TripleTerm;
  attestation: TripleTerm;
};

export function experienceTerms(input: ExperienceInput): ExperienceTerms {
  if (input.recipientId.toLowerCase() === input.attesterId.toLowerCase()) {
    throw new Error("A validation needs two different people");
  }
  const recipient = personAtom(input.profileOrigin, input.recipientId);
  const attester = personAtom(input.profileOrigin, input.attesterId);
  const mission = missionAtom(input.profileOrigin, input.missionId);
  const claim = experienceClaimTriple(recipient.id, mission.id);
  const attestation = attestationTriple(claim.id, attester.id);
  return {
    recipient,
    attester,
    mission,
    predicates: PREDICATES,
    claim,
    attestation,
  };
}

/** Atoms of a validation, in the order the publisher creates them. */
export function experienceAtoms(terms: ExperienceTerms): AtomTerm[] {
  return [
    terms.predicates.contributedTo,
    terms.predicates.attestedBy,
    terms.recipient,
    terms.attester,
    terms.mission,
  ];
}
export type ResourceTermsInput = {
  /** Web origin of the environment, e.g. `https://dev.allaboard.fr`. */
  profileOrigin: string;
  resourceId: string;
  authorId: string;
};

export type ResourceTerms = {
  resource: AtomTerm;
  author: AtomTerm;
  useful: AtomTerm;
  predicates: typeof PREDICATES;
  /** `(resource) hasTag (useful)`: a +1 deposits here. */
  claim: TripleTerm;
  /** Counter vault of {@link ResourceTerms.claim}: a -1 deposits here. */
  againstId: Hex;
  /** `(resource) authoredBy (author)`, created by the operator on approval. */
  authorship: TripleTerm;
};

/** Terms of a published resource: what members vote on, and who wrote it. */
export function resourceTerms(input: ResourceTermsInput): ResourceTerms {
  const resource = resourceAtom(input.profileOrigin, input.resourceId);
  const author = personAtom(input.profileOrigin, input.authorId);
  const claim = triple(resource.id, PREDICATES.hasTag.id, USEFUL_TAG.id);
  return {
    resource,
    author,
    useful: USEFUL_TAG,
    predicates: PREDICATES,
    claim,
    againstId: counterTripleId(claim.id),
    authorship: triple(resource.id, PREDICATES.authoredBy.id, author.id),
  };
}

/** Atoms of a resource, in the order the publisher creates them. */
export function resourceAtoms(terms: ResourceTerms): AtomTerm[] {
  return [
    terms.predicates.hasTag,
    terms.predicates.authoredBy,
    terms.useful,
    terms.resource,
    terms.author,
  ];
}

/**
 * Project atom: the stable public URL `<origin>/p/<project uuid>`, nothing
 * else. No title, text or repository on-chain (projects.md, ADR 0011 §2c).
 */
export function projectAtom(origin: string, projectId: string): AtomTerm {
  if (!UUID_RE.test(projectId)) {
    throw new Error(`Project atom needs a project uuid, got: ${projectId}`);
  }
  return atom(`${normalizeProfileOrigin(origin)}/p/${projectId.toLowerCase()}`);
}

export type ProjectTermsInput = {
  /** Web origin of the environment, e.g. `https://dev.allaboard.fr`. */
  profileOrigin: string;
  projectId: string;
  ownerId: string;
};

export type ProjectTerms = {
  owner: AtomTerm;
  project: AtomTerm;
  predicates: typeof PREDICATES;
  /** `(owner) contributedTo (project)`: a member's +1 deposits in its vault. */
  claim: TripleTerm;
};

/** Terms of a project: the claim members +1 (ADR 0011 §2c). */
export function projectTerms(input: ProjectTermsInput): ProjectTerms {
  const owner = personAtom(input.profileOrigin, input.ownerId);
  const project = projectAtom(input.profileOrigin, input.projectId);
  return {
    owner,
    project,
    predicates: PREDICATES,
    claim: triple(owner.id, PREDICATES.contributedTo.id, project.id),
  };
}

/** Atoms of a project, in the order the publisher creates them. */
export function projectAtoms(terms: ProjectTerms): AtomTerm[] {
  return [terms.predicates.contributedTo, terms.owner, terms.project];
}

export type ProjectContributorTermsInput = {
  /** Web origin of the environment, e.g. `https://dev.allaboard.fr`. */
  profileOrigin: string;
  projectId: string;
  contributorId: string;
};

export type ProjectContributorTerms = {
  contributor: AtomTerm;
  project: AtomTerm;
  predicates: typeof PREDICATES;
  /** `(co-contributor) contributedTo (project)`: a +1 that includes them deposits here too. */
  claim: TripleTerm;
};

/** Terms of a co-contributor: the shape of the owner's claim, on the same project atom. */
export function projectContributorTerms(
  input: ProjectContributorTermsInput,
): ProjectContributorTerms {
  const { owner, project, predicates, claim } = projectTerms({
    profileOrigin: input.profileOrigin,
    projectId: input.projectId,
    ownerId: input.contributorId,
  });
  return { contributor: owner, project, predicates, claim };
}

/** Atoms of a co-contributor's claim, in the order the publisher creates them. */
export function projectContributorAtoms(terms: ProjectContributorTerms): AtomTerm[] {
  return [terms.predicates.contributedTo, terms.contributor, terms.project];
}

export * from "./account.js";
export * from "./session-keys.js";
