# Art direction

**Last updated:** 2026-12-23
**Reference:** the landing page (`/`). The application follows it, never the other way round.
**Code:** [`globals.css`](../../packages/ui/src/styles/globals.css) (tokens and shared classes) · [`packages/ui/src/components/`](../../packages/ui/src/components/) (components) · Storybook **Foundations**

The landing reads the same variables as the application, so changing a token moves both. After a token change, check `/` first.

---

## Palette

A near-black night, hairlines, and four signal colours. Each signal has one meaning and exists as ink, line and fill.

| Family | Variables | Use |
|--------|-----------|-----|
| Stage | `--stage` `--stage-lift` `--stage-soft` `--stage-float` | Page, panels, secondary areas, menus and dialogs |
| Lines | `--line` `--rail` | Hairlines; the rail between two nodes |
| Fields | `--input` `--field` | Outline (at least 3:1 on every surface, so a field can be found) and fill, one step lighter than a panel |
| Ink | `--paper` `--copy` `--quiet` | Titles, text, details. All above 4.5:1 |
| **Mint** | `--arrival` (`-line` `-fill` `-soft` `-hover` `-ink`) | Solid: the main action. Tint (`-fill` + `-line`): what is selected. Panel (`-surface` + `-edge`): the help itself. The reader's own words have the tint without its outline. Ink: links, solved, in discussion |
| **Honey** | `--honey` (`-line` `-fill`) | Recognition only: a +1, a validated experience |
| **Ice** | `--ice` (`-line` `-fill`) | Neutral information: pending, in progress |
| **Coral** | `--coral` (`-line` `-fill`) | Urgent, destructive, errors |

- One solid mint button per screen: the main action. The other buttons are listed under [Buttons](#buttons).
- A state is a word in its colour (`Badge`), like "Résolue" on the landing. It has no box. A help request is "Urgent", "En discussion" or "Résolue".
- The indigo to pink gradient belongs to the logo and the wordmark (`.gradient-text`). It is not an interface colour.
- Rings (`Node`) share one colour, and open a row only when the thing has a state. A filled ring means one thing: settled (solved, accepted, validated). The state on the right says the rest. The colour stored with a subject only shows on its honeycomb cell: on hover in Explore, lit on the page of the subject.
- The shadcn names (`primary`, `accent`, `muted`, `destructive`…) map to these variables. Use them, or the Tailwind utilities `text-copy`, `bg-arrival-fill`, `text-honey`… No hexadecimal value in a component.

## Type

One class per role: size, line height, tracking and weight travel together.

| Class | Role |
|-------|------|
| `text-display` | Title of a sign-in page |
| `text-title` | `h1` of a page (`PageHeader`) |
| `text-heading` | `h2` of a section or panel |
| `text-subheading` | Title of a row or card |
| `text-lead` | Sentence under the page title |
| `text-label` · `text-meta` | Labels · dates, authors, counters |

French typography is part of the type: `typeset()` curves the apostrophes and ties `?`, `!`, `:` to the word before them. It is applied to every text of `messages/*.json` when it is loaded, and to what members write (`MemberText`, chat bubbles). `typesetTitle()` also drops the backticks of a title or an excerpt (`RowText` does it by itself).

A title leads its excerpt by one full step: 1.06 rem over 0.875 rem, then facts at 0.81 rem. Nothing that has to be read is smaller.

No uppercase kicker above a title, no monospace outside code. The mint gradient of "à plusieurs." is kept for the titles of the entry pages (`accent` of `AuthLayout`). `cn()` knows these classes ([`utils.ts`](../../packages/ui/src/lib/utils.ts)); add a new step there too.

## Layout

Three widths, one left edge (`Page`):

- `reading` (46 rem, the default) for a text, a form or a list. The content is on the left and the ribbon on the right, as on the landing.
- `aside`: the same column, plus one `PageColumns`, which holds the content and an `<aside>` level with it. The ribbon there is the one of the opening, smaller: it runs beside the title and is gone before the panel. For what belongs to the page but is not its text: requests without an answer beside the feed, queues beside the last requests in administration, supporters beside a project. On a narrower screen the two follow the order of the markup.
- `wide` for messages and for a table, with the same small ribbon beside the title.

A page opens in this order (`PageHeader`): way back, rule, title with the actions on its line, one sentence, `status` (states in their colours), `meta` (who, when, how many, with a middle dot between them: `.facts`). The rule is left out on a phone, as on the landing. There, a sentence that only introduces a list can go too (`descriptionOnPhone={false}`): the first item has to show early.

A line of text stops at about 75 characters: `RowText`, `MemberText` and the sentence under a title already do. The actions of a page share the line of its title, the main one last; on a phone they come after the text. A deletion waits at the foot of the page.

## Surfaces

- Panels are opaque, with one hairline and a 1 rem radius. No blur, no glow, no scale on hover.
- Radii go down with size: cards 1 rem, menus 0.75 rem, buttons and fields 0.55 rem, badges 0.45 rem.
- A list of similar items is **one** panel with rows, not one card per item.
- The title of a section is inside its panel, with a rule under it and a short state on the right.
- Hairlines inside a panel stop at the gutter (`.inset-rule`, `Rows`). The gutter is `px-(--gutter)`.
- The second outline (`.offset-frame`) belongs to a discussion: the question of a request, as in the landing chapter "Demande de l'aide".

## Buttons

| Variant | For |
|---------|-----|
| `default` | The main action of the screen, once. `size="cta"` on the entry pages |
| `soft` | The main action of a row, when a list holds many of them |
| `outline` | Secondary actions, search. Same outline as a field |
| `quiet` | An action that steps back, as underlined text: refuse, withdraw, cancel, clear |
| `quietDanger` | The same, in coral, for what cannot be undone: delete |
| `link` | An action inside a sentence or next to a label |
| `choice` | Filters. `choiceText`, words only, for the tabs of a section and for a second row of filters |
| `ghost` | A button that is only an icon |
| `destructive` | The confirmation of a deletion, not the button that asks for it |

The main action, when it cannot be used yet, is the same button unlit: deep green, dim mint label. The others only lose their contrast.

## Components

| Need | Use |
|------|-----|
| Page frame and title | `Page`, `PageHeader`, `SectionHeader` |
| List | `Rows`, `Row`, `RowTitle`, `RowText`, `RowMeta`, `RowFooter`, `Node` |
| Titled block | `Panel` (`status` on the right: "2 en attente"), `PanelNote`; a form goes in a `Card` |
| Counters | In the state of the panel they belong to, after a section title (`count` of `SectionHeader`) or in the details of the header. `StatStrip` when several counters have no section; never a row of boxes |
| Received +1 | `PlusOnes` ("+3"); `Recognition`, the plate of the landing, with its list in a panel below |
| What a member wrote | `MemberText`: `code` and fenced blocks, nothing else interpreted. In a list, `excerpt()` (web) |
| Table | `DataTable` in a `Panel` |
| Search | `SearchField`: one frame, with the button that sends (`submitLabel`) or clears (`children`) |
| Filters, tabs | `ChoiceRow` with `<Button variant="choice">` for a handful of choices. `FilterMenu` (web) when there are many: one button that shows the chosen value. The selected look follows `aria-pressed`, `aria-selected` or `aria-current`. On a phone the row slides to its last selected choice: put filters after the sort |
| Subject | `SubjectTag` (the name, in mint in the corner of a discussion), `SubjectCell` on the page of a subject. In Explore, a `HoneycombCell` holds the number of requests and `level` lights it |
| Nothing to show | `EmptyState`, or `PanelNote` inside a panel |
| Native controls | `NativeSelect`, `NativeCheck` |
| Conversation | Bubbles: mint tint without outline for the reader's own messages, plain panel for the others; a rule names each new day |
| Sign-in, sign-up, onboarding | `AuthPageShell` (web) on top of `AuthLayout`; `AuthSwitch` closes the panel with the way to the other page |

## Background and motion

- Every page sits on `AppAbstractBackground`: the light and the grain of the landing, and a still of its honeycomb ribbon.
- The ribbon starts where the reading column ends (`--column-end` in `globals.css`), so no line runs under a text or a button. An opaque panel may sit on it. On a phone it is the narrow ribbon of the opening, along the right edge: it scrolls away with the title, and the text of the header stops before it.
- The entry pages draw the moving ribbon (`HoneycombBackdrop`), with the geometry and shaders of the landing. Phones keep a lit still against the right edge, and reduced motion gets a single frame.
- One moment per page: the honey reflection that crosses the title and its rule once (`PageHeader`). The rest is limited to 0.15 to 0.3 s transitions on colour and border.
- `prefers-reduced-motion` and `forced-colors` turn the reflection off.

The two stills (wide screen and phone) are generated from the geometry of the landing, in the tones of its shader. After a change to `landing-honeycomb-geometry.ts` or to the light in `landing-honeycomb-webgl.ts`:

```bash
pnpm --filter api exec tsx "$PWD/scripts/branding/export-honeycomb-ribbon.ts"
```

## Checklist for a new screen

1. `Page` + `PageHeader`, no local background, no local colour.
2. `reading` unless it is a table.
3. One main action in solid mint. Tinted mint only for what is selected.
4. Lists in `Rows`: urgency and subject above the title, one state on the right, `RowFooter` with the facts on the left (author, date, replies, then tags) and the actions on the right.
5. Works at 320 px, with the keyboard, and with reduced motion.
6. Compare with `/` side by side.
