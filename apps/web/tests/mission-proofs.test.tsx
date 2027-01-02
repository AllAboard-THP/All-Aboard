import type { MissionProofs } from "@allaboard/types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";

import { ApplicantProofs, OwnProofs } from "@/components/features/mission-proofs";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const skill = (label: string) => ({ id: label, slug: label, label, active: true });
const lucas = { id: "lucas", displayName: "Lucas" };
const full: MissionProofs = {
  skills: [
    { skill: skill("CSS"), peers: 0, projectVoters: 0, missions: 0 },
    { skill: skill("React"), peers: 3, projectVoters: 2, missions: 1 },
  ],
  skillsWithPeers: 1,
  peers: 3,
  missions: {
    total: 2,
    latest: [
      { id: "m9", title: "Login page", author: lucas, validatedAt: "2026-11-20T10:00:00.000Z" },
      { hidden: true, author: lucas, validatedAt: "2026-11-10T10:00:00.000Z" },
    ],
  },
  projects: {
    total: 1,
    best: [
      {
        id: "p1",
        title: "Bike map",
        repoProof: { kind: "owner", verifiedAt: "2026-12-20T10:00:00.000Z" },
      },
    ],
  },
};
const none: MissionProofs = {
  skills: [{ skill: skill("React"), peers: 0, projectVoters: 0, missions: 0 }],
  skillsWithPeers: 0,
  peers: 0,
  missions: { total: 0, latest: [] },
  projects: { total: 0, best: [] },
};
/** The words, without the no-break spaces of French typography. */
const text = (id: string) => screen.getByTestId(id).textContent!.replace(/[\u00a0\u202f]/g, " ");

describe("proofs next to an application", () => {
  afterEach(cleanup);

  it("says who vouches, each source apart", () => {
    renderWithI18n(<ApplicantProofs proofs={full} folded={false} />, { locale: "en" });
    const said = text("applicant-proofs");
    expect(said).toContain("1 of the 2 wanted skills has a +1, from 3 people");
    expect(said).toContain("CSS: nothing on All-Aboard yet");
    expect(said).toContain(
      "React: +1 from 3 peers · 2 people through their projects · 1 validated mission",
    );
    expect(said).toContain("Login page, by Lucas (Nov 20, 2026)");
    expect(said).toContain("mission removed by moderation, by Lucas (Nov 10, 2026)");
    expect(said).toContain("1 project with these skills: Bike map (Verified repository)");
    expect(screen.getByRole("link", { name: "Login page" }).getAttribute("href")).toBe(
      "/missions/m9",
    );
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("agrees in French", () => {
    renderWithI18n(<ApplicantProofs proofs={full} folded={false} />);
    expect(text("applicant-proofs")).toContain(
      "1 compétence demandée sur 2 a un +1, de 3 personnes",
    );
  });

  it("does not turn an absence into a judgement", () => {
    renderWithI18n(<ApplicantProofs proofs={none} folded={false} />, { locale: "en" });
    expect(text("applicant-proofs")).toContain("It does not mean that they cannot do it.");
  });

  it("folds once the author has chosen, and goes when there is nothing", () => {
    renderWithI18n(<ApplicantProofs proofs={full} folded />);
    expect(screen.getByTestId("applicant-proofs").tagName).toBe("DETAILS");
    cleanup();
    renderWithI18n(<ApplicantProofs proofs={none} folded />);
    expect(screen.queryByTestId("applicant-proofs")).toBeNull();
  });

  it("tells the applicant what will be seen, or how to get a first +1", () => {
    renderWithI18n(<OwnProofs proofs={full} viewerId="alice" />, { locale: "en" });
    expect(text("own-proofs")).toContain("What the author will see next to your message");
    expect(text("own-proofs")).toContain("Its author validated the work, not each skill.");
    cleanup();
    renderWithI18n(<OwnProofs proofs={none} viewerId="alice" />, { locale: "en" });
    expect(screen.getByRole("link", { name: "your profile" }).getAttribute("href")).toBe(
      "/users/alice",
    );
  });
});
