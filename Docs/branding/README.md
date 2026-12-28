# Branding and visual library

**Last updated:** 2026-12-23

Start here to find All-Aboard’s approved visual concepts, shipped assets and earlier iterations.

- [Retained prototypes](#retained-prototypes) includes concepts approved for future use.
- [Production assets](#production-assets) links to the source files used in the app.
- [Previous versions](#previous-versions) links to earlier implementations and drafts.

When a maintainer explicitly retains or approves a visual, update this library in the same change. Add its name, intended use and source or preview link. Save a standalone prototype or source file under [`retained/`](retained/) if it has no canonical file in the repository. For an existing production asset, link to its source at its current path. Update the entry when a design ships or is superseded.

---

## Brand alignment (canonical)

The landing page is the reference for the whole product. Its palette, type and effects live in shared tokens that the application reads too. How to use them on a screen: [art-direction.md](../design-system/art-direction.md). Source of truth in code:

| Element | Canonical reference | Values |
|---------|---------------------|--------|
| **Logo mark** | [`AllAboardLogoMark`](../../packages/ui/src/components/allaboard-logo-mark.tsx) · [`logo-mark.png`](../../packages/ui/src/assets/logo-mark.png) · [`logo-mark.svg`](../../packages/ui/src/assets/logo-mark.svg) | **PNG** immutable; regen vector SVG: `python3 scripts/branding/export-logo-mark-svg.py` |
| **Wordmark** | [`gradient-text`](../../packages/ui/src/styles/globals.css) + [`BrandLogo`](../../packages/ui/src/patterns/legacy-ui.tsx) | **All-Aboard** (or **AllAboard** in Storybook labels) — Inter, bold, gradient fill |
| **Stage** | `--stage`, `--stage-lift`, `--line` in [`globals.css`](../../packages/ui/src/styles/globals.css) | `#06080d` page · `#0b1220` panels · `#263747` hairlines |
| **Primary** | `--arrival` (`--primary`) | `#c2ffed` — mint: actions, selection, solved |
| **Recognition** | `--honey` | `#ffc76b` — [Miel doré](retained/miel-dore.svg): +1 and validated experience only |
| **Other signals** | `--ice`, `--coral` | `#9dcde0` information, pending · `#ff9f95` urgent, destructive, errors |
| **Logo gradient** | `.gradient-text`, logo SVG | `linear-gradient(135deg, #6366f1 0%, #ec4899 100%)` — logo and wordmark only, never an interface colour |
| **Typography** | `--font-sans` | **Inter**, ui-sans-serif fallback stack |

**Do not use** off-brand palettes (e.g. teal + coral) unless explicitly exploring alternates — document them as non-canonical.

Storybook: **Patterns/Legacy Brand** (`legacy-brand.stories.tsx`).

---

## Retained prototypes

- **Miel doré** · `#FFC76B` · Shipped in the landing ribbon’s signature filament and in the application (`--honey`), where it marks recognition only: a **+1** on a skill, a validated experience. Keep mint for the main action. [Color swatch and +1 preview](retained/miel-dore.svg).

- **Torsion en S** · Landing page motion concept. A black-wireframe mesh on white fills the left edge and narrows toward the right. The prototype includes play, pause and a speed control. Open the [standalone HTML prototype](retained/torsion-en-s.html) in a browser.

- **Torsion en S · Parcours serpentin** · Six synchronized left-to-right crossings with offscreen returns, a shared pause control and reduced-motion support. Retained for future use on another page. Open the [standalone preview](retained/torsion-parcours/index.html) or reuse the [React source](retained/torsion-parcours/landing-torsion-mesh.tsx) and its [geometry](retained/torsion-parcours/landing-torsion-geometry.ts). The original placement in the landing is preserved at commit `cc7a412`.

- **Nid d’abeilles en torsion S** · Hexagonal cells wrap a twisting 3D wireframe tube. The [standalone HTML prototype](retained/nid-abeilles-torsion-s.html) includes playback and speed controls. The landing adapts it into one vertical ribbon that curves between sections.

- **Fibre signature** · [Original indigo study](retained/fibre-signature.svg) · [Landing implementation](../../apps/web/components/features/landing-honeycomb-geometry.ts). A single Miel doré (`#FFC76B`) filament spirals around the mesh, fading behind the cylinder and returning to the foreground.

## Production assets

Production rasters ship in [`packages/ui/src/assets/`](../../packages/ui/src/assets/), bundled with `@allaboard/ui`.

**Naming:** feed rasters use `concept-feed-hero` (PNG, via `export-hero-raster-4k.mjs`). The landing hero is code, not a file in this folder.

| ID | File | Usage | Notes |
|----|------|-------|-------|
| **Reflet de miel** | [Title and hairline animation](../../apps/web/components/features/landing-experience.module.css) · [Entry timing](../../apps/web/components/features/landing-honeycomb-ribbon.tsx) | Landing `/`, introduction and four chapters. Title of every application page: [`PageHeader`](../../packages/ui/src/components/page-header.tsx) (`.honey-title`, `.chapter-rule--honey`) | A single [Miel doré](retained/miel-dore.svg) reflection crosses the title and chapter rule as the content comes into focus. Text stays fixed. The final registration section keeps its own fade. Disabled for reduced motion and forced colours. |
| **landing-ribbon** | [Animation](../../apps/web/components/features/landing-honeycomb-ribbon.tsx) · [Three.js shaders](../../apps/web/components/features/landing-honeycomb-webgl.ts) · [geometry](../../apps/web/components/features/landing-honeycomb-geometry.ts) | Landing `/` | Large honeycomb cells twist along a three-dimensional S-curve. Elastic compression, glass junctions and [reflected light](../../apps/web/components/features/landing-honeycomb-reflection.ts) follow the moving mesh. A damped camera dollies toward the crossing between community and mentoring, orbits the tangent (16° desktop, 10° mobile), then pulls back. Macro lighting reveals rounded filaments, a golden helix and soft bokeh. Focus follows a junction while the twist slows briefly. The tube keeps a steady radius there. The [section fades](../../apps/web/components/features/landing-section-fades.ts) follow scroll in either direction. Copy stays still while reading and clears the frame for the close-up. On short screens the explanation and example fade in separately in the same fixed space. On phones, broad S-curves pass behind the fixed sections. [Soft-edged backdrops](../../apps/web/components/features/landing-experience.module.css) use the stage colour and fade with the copy, revealing the full ribbon between chapters. The mobile camera keeps a wider view of the S. Reduced motion keeps the camera still and restores normal document flow. [Scroll inertia and breathing pauses](../../apps/web/components/features/landing-honeycomb-motion.ts) modulate the twist. Pearlescent highlights, selective focus and [glass reflections](../../apps/web/components/features/landing-honeycomb-glass.ts) follow the cells. Selecting the reply sends light to the discussion. Two of six filaments [trace the sails](../../apps/web/components/features/landing-honeycomb-sails.ts) once above registration and fade slowly. Includes chapter pulses, pointer interaction, a Canvas fallback and reduced-motion support. |
| **entry-ribbon** | [`honeycomb-backdrop.tsx`](../../apps/web/components/features/honeycomb-backdrop.tsx) | Sign-in, sign-up, onboarding, forgotten password | The landing ribbon beside the form, with the same geometry and shaders, a fixed camera and no scroll effect. One still frame with reduced motion. On phones, one still drawn on a Canvas against the right edge, without the 3D library. |
| **ribbon-still** | [`honeycomb-ribbon.svg`](../../packages/ui/src/assets/honeycomb-ribbon.svg) · [`honeycomb-ribbon-phone.svg`](../../packages/ui/src/assets/honeycomb-ribbon-phone.svg) · [generator](../../scripts/branding/export-honeycomb-ribbon.ts) | Every page with a reading column, through `AppAbstractBackground` | Vector stills of the landing ribbon beside the content: the mentoring chapter on a wide screen, the opening on a phone (20 and 13 KB, 6 and 4 KB compressed). Generated from the landing geometry with the tones and the light of its shader: rerun the script instead of editing the files. |
| **sail-mark** | [`sail-mark.tsx`](../../packages/ui/src/components/sail-mark.tsx) | Messages, when no conversation is open | The two sails of the logo as a mint outline, drawn once. Decorative: it never replaces the logo. |
| **subject-cell** | [`subject.tsx`](../../packages/ui/src/components/subject.tsx) | Explore, subject pages | One honeycomb cell per subject. In Explore it holds the number of requests: the more there are, the more light in the cell. It takes the colour of the subject on hover and on its own page. |
| **recognition** | [`recognition.tsx`](../../packages/ui/src/components/recognition.tsx) · [`plus-ones.tsx`](../../packages/ui/src/components/plus-ones.tsx) | Public profile, project page | The lit panel of the landing chapter "Ce que tu transmets compte aussi", with the number of +1 received in [Miel doré](retained/miel-dore.svg). |
| **feed-hero** | [`concept-feed-hero.png`](../../packages/ui/src/assets/concept-feed-hero.png) | Not displayed by any page (`FeedConceptBackground` is unused) | 2704×1520 — morning illustrated scene |
| **logo-mark** | [PNG](../../packages/ui/src/assets/logo-mark.png) · [SVG](../../packages/ui/src/assets/logo-mark.svg) | App chrome, Storybook, favicon source | PNG immutable per project rule |

Index stub: [`assets/README.md`](assets/README.md) (no binaries here — `Docs/` is excluded from Docker context).

---

## Previous versions

- **Organic landing network** · An earlier landing animation based on a hand-drawn sketch, with breathing cells and light signals. See [the original implementation](https://github.com/AllAboard-THP/All-Aboard/blob/8e2a2bc893ee69c52b2227780170bb6c9442817e/packages/ui/src/patterns/landing-cell-field.tsx) and [PR #162](https://github.com/AllAboard-THP/All-Aboard/pull/162).

### Drafts (`drafts/`)

Work-in-progress or reference rasters — **not** wired to production UI.

| File | Notes |
|------|-------|
| [landing-mural-no-signature.jpg](drafts/landing-mural-no-signature.jpg) | Street-art mural exploration — no signature |
| [landing-mural-street-art-draft.jpg](drafts/landing-mural-street-art-draft.jpg) | Earlier mural iteration |
| [DSC_7309.jpg](drafts/DSC_7309.jpg) | Reference photo (source material) |

---

### Archived concepts

Earlier hero iterations (`concept-1`, `concept-2`, Seine/Vendee variants, etc.) were **removed from the repo** to reduce asset weight. Regeneration constraints: [.cursor/rules/branding-hero-4k.mdc](../../.cursor/rules/branding-hero-4k.mdc).

When shipping a new raster, export it to `packages/ui/src/assets/`, bump the revision constant in the relevant background component and update the production entry.

---

## Generation constraints

When regenerating or editing concept visuals (AI or manual):

- **Only what the human asks** — change **only** the element explicitly requested.
- **Never use “sharp”** in **image prompts** (model keyword).
- **Background = scenery only** — never bake login cards, buttons, headlines, or UI mockups into hero rasters.
- **Do not overwrite** production assets in `packages/ui/src/assets/` without explicit human approval.

### Hero raster resolution (mandatory)

| Term | Meaning |
|------|---------|
| **Native 4K** | Source **≥ 3840 px wide** before upscale — true detail |
| **Deploy 4K** | Canonical file **3840 × 2560** in `packages/ui/src/assets/` |

**Priority:** true 4K source → else Cursor generator (~1536×1024) in **editorial illustration** style → `export-hero-raster-4k.mjs` (warns on upscale).

```bash
node scripts/branding/export-hero-raster-4k.mjs \
  --source <draft> \
  --basename concept-feed-hero
```

After a **feed** export: bump the revision constant in `feed-concept-background.tsx`. The landing page renders its vertical honeycomb ribbon in code. Keep `concept-landing-hero` out of raster exports.

---

## Usage

- **Format:** 16:9 hero-friendly; top area kept clear for optional headline overlay.
- **Language:** Illustrations are locale-neutral; user-facing copy remains French in product UI.
- **Status:** Landing = **vertical honeycomb ribbon** (`LandingHoneycombRibbon`). Entry pages = the same ribbon beside the form. Application = its still (`honeycomb-ribbon.svg`).
