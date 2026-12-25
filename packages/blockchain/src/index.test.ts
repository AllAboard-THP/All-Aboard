import { calculateAtomId } from "@0xintuition/ids";
import { attestedById } from "@0xintuition/predicates/attestedBy";
import { contributedToId } from "@0xintuition/predicates/contributedTo";
import { authoredById } from "@0xintuition/predicates/authoredBy";
import { expertInId } from "@0xintuition/predicates/expertIn";
import { hasTagId } from "@0xintuition/predicates/hasTag";
import { describe, expect, it } from "vitest";
import {
  attestationTriple,
  certificationAtoms,
  certificationTerms,
  claimTriple,
  counterTripleId,
  experienceAtoms,
  experienceTerms,
  missionAtom,
  normalizeProfileOrigin,
  personAtom,
  PREDICATES,
  resourceAtom,
  resourceAtoms,
  resourceTerms,
  projectAtom,
  projectAtoms,
  projectContributorAtoms,
  projectContributorTerms,
  projectTerms,
  skillAtom,
  USEFUL_TAG,
  type Hex,
} from "./index";

/**
 * Golden values from the real testnet run of spike #161 (2026-11-02,
 * blocks 9375153 to 9375155). Contract reads confirm both triples exist.
 * If one of these fails, the code no longer produces the ids on-chain.
 */
const SPIKE = {
  person: "0x221df0daec9b22f92a666df44ab942f55568dd43b55c643906c32bc4eb303189",
  peer: "0x33875ca1e788d5e9b6b2e1f6b6d2f487c2d1f8dc1595f7a912cb1ddcc34eda12",
  skillRails: "0x3efcde361657ca649e2228d4a70608e9402231f6930fd49e91c1649cba433eb2",
  claim: "0x650cf78e0e2837a891777efbc710c1258fcead4df5bbed57e8e27a8a9688d971",
  plusOne: "0x8ab8777b0ed073b51d0f3f2c98ec3694b828180b376ad7f650133b4066a973c3",
} as const;

describe("golden ids (spike #161, on testnet)", () => {
  it("skill atom bytes for Ruby on Rails", () => {
    const skill = skillAtom("Ruby on Rails");
    expect(skill.data).toBe(
      '{"@context":"https://schema.org/","@type":"DefinedTerm","name":"Ruby on Rails"}',
    );
    expect(skill.id).toBe(SPIKE.skillRails);
  });

  it("claim and +1 triple ids", () => {
    // The spike used placeholder person URLs; the triple ids only depend on atom ids.
    expect(
      calculateAtomId("https://example.org/allaboard-spike-161/u/recipient"),
    ).toBe(SPIKE.person);
    const claim = claimTriple(SPIKE.person, SPIKE.skillRails);
    expect(claim.id).toBe(SPIKE.claim);
    expect(attestationTriple(claim.id, SPIKE.peer).id).toBe(SPIKE.plusOne);
  });

  it("predicates match the registry", () => {
    expect(PREDICATES.expertIn.id).toBe(expertInId);
    expect(PREDICATES.attestedBy.id).toBe(attestedById);
    expect(PREDICATES.expertIn.id.startsWith("0x4c286cc4")).toBe(true);
    expect(PREDICATES.attestedBy.id.startsWith("0x46edc699")).toBe(true);
  });
});

describe("person atom", () => {
  const user = "3E08BA07-BC82-4D47-A3F8-BCA99C378C80";

  it("is the stable /u/<uuid> URL on the given origin", () => {
    expect(personAtom("https://allaboard.fr/", user).data).toBe(
      "https://allaboard.fr/u/3e08ba07-bc82-4d47-a3f8-bca99c378c80",
    );
    expect(personAtom("https://allaboard.fr", user).id).toBe(
      personAtom("https://ALLABOARD.fr/", user.toLowerCase()).id,
    );
  });

  it("rejects non-uuid ids and origins with a path", () => {
    expect(() => personAtom("https://allaboard.fr", "bob")).toThrow();
    expect(() => normalizeProfileOrigin("https://allaboard.fr/fr")).toThrow();
    expect(() => normalizeProfileOrigin("ftp://allaboard.fr")).toThrow();
    expect(() => normalizeProfileOrigin("not a url")).toThrow();
  });
});

describe("certificationTerms", () => {
  const input = {
    profileOrigin: "https://dev.allaboard.fr",
    recipientId: "3e08ba07-bc82-4d47-a3f8-bca99c378c80",
    attesterId: "93fe224f-b121-4d3e-8c9a-3755ff91e00c",
    skillLabel: "Node.js",
  };

  it("links recipient, skill, claim and +1", () => {
    const terms = certificationTerms(input);
    expect(terms.claim.subjectId).toBe(terms.recipient.id);
    expect(terms.claim.objectId).toBe(terms.skill.id);
    expect(terms.attestation.subjectId).toBe(terms.claim.id);
    expect(terms.attestation.objectId).toBe(terms.attester.id);
    expect(certificationAtoms(terms).map((a) => a.id)).toEqual([
      PREDICATES.expertIn.id,
      PREDICATES.attestedBy.id,
      terms.recipient.id,
      terms.attester.id,
      terms.skill.id,
    ]);
  });

  it("is deterministic, and shares the claim between peers", () => {
    const a = certificationTerms(input);
    const b = certificationTerms({
      ...input,
      attesterId: "11111111-1111-4111-8111-111111111111",
    });
    expect(certificationTerms(input)).toEqual(a);
    expect(b.claim.id).toBe(a.claim.id);
    expect(b.attestation.id).not.toBe(a.attestation.id);
  });

  it("rejects a +1 to oneself", () => {
    expect(() =>
      certificationTerms({ ...input, attesterId: input.recipientId }),
    ).toThrow();
  });

  it("gives each triple a different counter vault", () => {
    const { attestation } = certificationTerms(input);
    const counter: Hex = counterTripleId(attestation.id);
    expect(counter).not.toBe(attestation.id);
  });
});

/**
 * Golden values for experience certifications (ADR 0010 §2). Not on-chain yet:
 * they freeze the bytes so a refactor cannot silently move the ids.
 */
describe("experience terms (ADR 0010)", () => {
  const input = {
    profileOrigin: "https://dev.allaboard.fr",
    missionId: "5B0F7C1E-2D3A-4C5B-9E8F-0A1B2C3D4E5F",
    recipientId: "3e08ba07-bc82-4d47-a3f8-bca99c378c80",
    attesterId: "93fe224f-b121-4d3e-8c9a-3755ff91e00c",
  };

  it("contributedTo matches the registry", () => {
    expect(PREDICATES.contributedTo.id).toBe(contributedToId);
    expect(PREDICATES.contributedTo.id).toBe(
      "0x88a77127ef88a3abe7130b47a11e90b1ddad8c66a36c6cc9456688143ee8977a",
    );
  });

  it("mission atom is only the /m/<uuid> URL", () => {
    const mission = missionAtom("https://dev.allaboard.fr/", input.missionId);
    expect(mission.data).toBe(
      "https://dev.allaboard.fr/m/5b0f7c1e-2d3a-4c5b-9e8f-0a1b2c3d4e5f",
    );
    expect(mission.id).toBe(
      "0x4611e7db218e16fff8a4572b1571be8856f3774650891f34738b4aae8b902647",
    );
    expect(() => missionAtom("https://dev.allaboard.fr", "m-1")).toThrow();
  });

  it("links participant, mission, claim and validation", () => {
    const terms = experienceTerms(input);
    expect(terms.claim.subjectId).toBe(terms.recipient.id);
    expect(terms.claim.predicateId).toBe(PREDICATES.contributedTo.id);
    expect(terms.claim.objectId).toBe(terms.mission.id);
    expect(terms.attestation.subjectId).toBe(terms.claim.id);
    expect(terms.attestation.predicateId).toBe(PREDICATES.attestedBy.id);
    expect(terms.attestation.objectId).toBe(terms.attester.id);
    expect(terms.claim.id).toBe(
      "0xd07cc47d5fe18b1626a0086f215a37901ab20fa3369b4be1ca58b0260c7228f1",
    );
    expect(terms.attestation.id).toBe(
      "0xa20c187389ea3c873df7b6116af0f5d13181e91b140445281b1e44f8ef1f0dcb",
    );
    expect(experienceAtoms(terms).map((a) => a.id)).toEqual([
      PREDICATES.contributedTo.id,
      PREDICATES.attestedBy.id,
      terms.recipient.id,
      terms.attester.id,
      terms.mission.id,
    ]);
  });

  it("rejects validating oneself", () => {
    expect(() =>
      experienceTerms({ ...input, attesterId: input.recipientId }),
    ).toThrow();
  });
});

/**
 * Resource votes (ADR 0011 §2b). Ids checked against the MultiVault on testnet
 * (`calculateAtomId`, `calculateTripleId`, `getCounterIdFromTripleId`,
 * 2026-12-18): if one fails, votes would go to other vaults than the ones
 * already used.
 */
describe("resource terms (ADR 0011 §2b)", () => {
  const input = {
    profileOrigin: "https://dev.allaboard.fr",
    resourceId: "5B0F7C1E-2D3A-4C5B-9E8F-0A1B2C3D4E5F",
    authorId: "3e08ba07-bc82-4d47-a3f8-bca99c378c80",
  };

  it("hasTag and authoredBy match the registry", () => {
    expect(PREDICATES.hasTag.id).toBe(hasTagId);
    expect(PREDICATES.authoredBy.id).toBe(authoredById);
    expect(PREDICATES.hasTag.id).toBe(
      "0x137f29ea8a0422c9d1003ece2e1883e916d4a106da0a897279842ffbb793229a",
    );
    expect(PREDICATES.authoredBy.id).toBe(
      "0x19e5da5af4adf03fb4d69e6910be4f17f9c612d98f150d2e9e0f3569cea304a9",
    );
  });

  it("useful tag bytes are frozen", () => {
    expect(USEFUL_TAG.data).toBe(
      '{"@context":"https://schema.org/","@type":"DefinedTerm","name":"useful","description":"The subject is worth reading or using for its topic"}',
    );
    expect(USEFUL_TAG.id).toBe(
      "0x9865793fb0dfaadef71778550e75778a1236eec5dfc007e19d147e48a5f56207",
    );
    // Not the atom of a skill that would be called "useful".
    expect(skillAtom("useful").id).not.toBe(USEFUL_TAG.id);
  });

  it("resource atom is only the /r/<uuid> URL", () => {
    const resource = resourceAtom("https://dev.allaboard.fr/", input.resourceId);
    expect(resource.data).toBe(
      "https://dev.allaboard.fr/r/5b0f7c1e-2d3a-4c5b-9e8f-0a1b2c3d4e5f",
    );
    expect(resource.id).toBe(
      "0xe8e5df9f904a964b6e4d4410bbab2d9b1c38c5b7f8ca9fbcbde716ff0f8ff5fa",
    );
    expect(() => resourceAtom("https://dev.allaboard.fr", "r-1")).toThrow();
  });

  it("links the resource to the useful tag, its counter vault and its author", () => {
    const terms = resourceTerms(input);
    expect(terms.claim.subjectId).toBe(terms.resource.id);
    expect(terms.claim.predicateId).toBe(PREDICATES.hasTag.id);
    expect(terms.claim.objectId).toBe(USEFUL_TAG.id);
    expect(terms.claim.id).toBe(
      "0x77b79ed5bd11fc49d2ea8a5e51c99f75963cca45f0466d3f507c5674426f3b33",
    );
    expect(terms.againstId).toBe(counterTripleId(terms.claim.id));
    expect(terms.againstId).toBe(
      "0x6071d9fdb057b0189ee0e8528c1be3aa377e9d5491447de24dd0b047a33b5435",
    );
    expect(terms.authorship.subjectId).toBe(terms.resource.id);
    expect(terms.authorship.predicateId).toBe(PREDICATES.authoredBy.id);
    expect(terms.authorship.objectId).toBe(personAtom(input.profileOrigin, input.authorId).id);
    expect(terms.authorship.id).toBe(
      "0x07fdeb8c4472e0935d1857626f947d4b611e51d1ff6dac42f6aaf92d15e227d1",
    );
    expect(resourceAtoms(terms).map((a) => a.id)).toEqual([
      PREDICATES.hasTag.id,
      PREDICATES.authoredBy.id,
      USEFUL_TAG.id,
      terms.resource.id,
      terms.author.id,
    ]);
  });

  it("every resource shares the useful tag, not the claim", () => {
    const other = resourceTerms({
      ...input,
      resourceId: "0e6c5f8a-1b2c-4d3e-9f40-5a6b7c8d9e0f",
    });
    expect(other.useful.id).toBe(USEFUL_TAG.id);
    expect(other.claim.id).not.toBe(resourceTerms(input).claim.id);
  });
});

/**
 * Project +1s (ADR 0011 §2c). Ids checked against the MultiVault on testnet
 * (`calculateAtomId`, `calculateTripleId`, 2026-12-19).
 */
describe("project terms (ADR 0011 §2c)", () => {
  const input = {
    profileOrigin: "https://dev.allaboard.fr",
    projectId: "7C2E9A10-4B6D-4E8F-9A1B-2C3D4E5F6A7B",
    ownerId: "3e08ba07-bc82-4d47-a3f8-bca99c378c80",
  };

  it("project atom is only the /p/<uuid> URL", () => {
    const project = projectAtom("https://dev.allaboard.fr/", input.projectId);
    expect(project.data).toBe("https://dev.allaboard.fr/p/7c2e9a10-4b6d-4e8f-9a1b-2c3d4e5f6a7b");
    expect(project.id).toBe(
      "0x0a43b00a1b46a4d7282fa172125b60ce001a4f255a05ddb20281602ee1c6c989",
    );
    expect(() => projectAtom("https://dev.allaboard.fr", "p-1")).toThrow();
  });

  it("members +1 (owner) contributedTo (project), like a mission experience", () => {
    const terms = projectTerms(input);
    expect(terms.claim.subjectId).toBe(personAtom(input.profileOrigin, input.ownerId).id);
    expect(terms.claim.predicateId).toBe(PREDICATES.contributedTo.id);
    expect(terms.claim.objectId).toBe(terms.project.id);
    expect(terms.claim.id).toBe(
      "0x5bf8b818bbbd7e026ddc8e1fb4b2b34bc686521ed2e38eee455987f7f2b91fb0",
    );
    expect(projectAtoms(terms).map((a) => a.id)).toEqual([
      PREDICATES.contributedTo.id,
      terms.owner.id,
      terms.project.id,
    ]);
  });

  it("a co-contributor has their own claim, on the same project atom", () => {
    const owner = projectTerms(input);
    const contributorId = "93fe224f-b121-4d3e-8c9a-3755ff91e00c";
    const terms = projectContributorTerms({
      profileOrigin: input.profileOrigin,
      projectId: input.projectId,
      contributorId,
    });
    expect(terms.project).toEqual(owner.project);
    expect(terms.contributor).toEqual(personAtom(input.profileOrigin, contributorId));
    // Equal to `calculateTripleId` of the testnet MultiVault (read 2026-12-25).
    expect(terms.claim.id).toBe(
      "0xd929825a3904428ce712b08bd7552f2febb5bcd51105782cf505eba2e8bcd0cf",
    );
    expect(terms.claim.id).not.toBe(owner.claim.id);
    expect(projectContributorAtoms(terms).map((a) => a.id)).toEqual([
      PREDICATES.contributedTo.id,
      terms.contributor.id,
      terms.project.id,
    ]);
  });
});
