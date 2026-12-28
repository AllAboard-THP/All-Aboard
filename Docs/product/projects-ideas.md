# Projects — ideas to enrich the feature

**Status:** brainstorm, 2026-12-20. **Not a decision**, except for the ideas marked as built. The findings ("today…") describe the app on that date, before slices 5 to 7.

Related: [projects.md](projects.md) (source of truth for what is specified and built).

| # | Idea | Effort | State on 2026-12-27 |
|---|------|--------|---------------------|
| 1 | Public, shareable project page | S | Built (slice 5) |
| 2 | Fill the `/projects` page | S | Built (slice 6; "looking for help" filter in slice 8) |
| 3 | A more visual page | S | Built: demo link and reports, cover and share image ([slices 12 and 13](projects.md#slices-12-and-13--a-more-visual-page-specified-2026-12-25)). No demo video |
| 4 | +1 by skill | M | Built (slice 7) |
| 5 | Verified GitHub repository | M | Built ([slices 14 and 15](projects.md#slices-14-and-15--a-verified-repository-specified-2026-12-25)): the member connects GitHub, instead of a link in the README |
| 6 | "This project is looking for help" | M | Built ([slice 8](projects.md#slice-8--looking-for-help-specified-2026-12-22)): linked help request. Open spots: applications and hub filter built ([slices 16 and 17](projects.md#slices-16-and-17--open-spots-specified-2026-12-26)) |
| 7 | Co-contributors | M | Built: the team, +1 for the team, their claims on Intuition ([slices 9 to 11](projects.md#slices-9-to-11--co-contributors-specified-2026-12-23)) |
| 8 | Project news in the feed | M | Built: new projects, open spots, updates from the team ([slices 18 and 19](projects.md#slices-18-and-19--projects-in-the-feed-specified-2026-12-26)). No +1 milestone |
| 9 | AI help when filling in a project | M | Built, on dev, next on staging ([slice 20](projects.md#slice-20--ai-help-for-the-form-specified-2026-12-27)): a summary and skills from the description, through `apps/agent` and Claude |

Effort: S (small), M (medium), L (large).

**The underlying problem**: today a project is a static card with a counter, cut off from the rest of the app. The ideas that pay off most connect it to what already exists: skills, peer help, missions, mentors, Intuition.

---

## Visibility: make projects exist

### 1. A public, shareable project page (S)

- Today `/projects/[id]` and the API require a session. The `/p/<id>` URL published on Intuition therefore sends an outside visitor to the login page. This is a real gap: the ADR expects someone reading the proof to be able to see the project.
- Public reading, with a clean share preview (Open Graph), would make projects shareable on LinkedIn.
- It directly serves the two priority monetization leads, recruitment and schools.

### 2. Fill the `/projects` page (S)

- The sidebar entry leads to an empty page.
- It would be enough to:
  - list recent projects and the most endorsed ones;
  - filter by skill, as for missions;
  - highlight projects that are looking for help (see idea 6).

### 3. A more visual page (S)

- A link to a live demo, and a cover image or screenshots.
- Later, a short demo video, using the recording infrastructure already built for the chat.

---

## Credibility: make the +1 mean something

### 4. A +1 that names the skill (M)

- Today a +1 only says "I like this".
- The voter would pick from the project's skills: "I confirm the TypeScript".
- The profile would then show, under each skill, "recognized through their projects", next to the peer +1s. This is open question 5 of the spec, and the same mechanism as the one planned for resources.

### 5. A verified GitHub repository (M)

- Prove that the repository belongs to the member, without a GitHub login: they add the `/p/<id>` URL to their README, and the API checks it.
- Also show repository information: stars, language, last commit.
- Recruitment needs this "verified" badge.

---

## Activity: connect projects to peer help

### 6. "This project is looking for help" (M)

- From a project, ask for a review or for help, which pre-fills a help request linked to the project.
- Or open contribution spots with the skills wanted.
- This is the heart of the app, mutual help between students and mentors, applied to projects.

### 7. Co-contributors (M)

- Invite other members to a project. Each one confirms and gets their own "contributed to this project" claim on Intuition; the on-chain shape already allows it.
- Projects become collective (school projects, hackathons), and each contributor can use them in their CV.

### 8. Project news in the feed (M)

- Short progress updates, visible in the community feed: new project, new version, +1 milestone.
- It gives a reason to come back.

### 9. AI help when filling in a project (S)

- Suggest a summary and skills from the imported README, reusing the tag suggestion already used for help requests.
- Filling in a project becomes almost automatic.

---

## Recommendation

Start with a trio, in this order (all three are built since):

1. **The public page (idea 1)**: it fixes a real defect and makes projects presentable outside the app.
2. **The `/projects` page (idea 2)**: it finally gives the navigation entry some content.
3. **The +1 by skill (idea 4)**: it gives the vote meaning and feeds the CV, which is the promise of the product.

Next came "looking for help" (idea 6, built) and co-contributors (idea 7, specified on 2026-12-23), which turn projects into activity rather than a showcase.
