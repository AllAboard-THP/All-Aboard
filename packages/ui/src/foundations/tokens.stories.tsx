import type { Meta, StoryObj } from "@storybook/react";

import { Page, PageHeader, SectionHeader } from "../components/page-header";

const meta = {
  title: "Foundations/Tokens",
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "La palette de la landing, lue par toute l’application. Source unique : `styles/globals.css`.",
      },
    },
  },
  tags: ["autodocs"],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

type Swatch = { token: string; role: string };

const groups: { title: string; description: string; swatches: Swatch[] }[] = [
  {
    title: "Scène",
    description: "Du fond de page vers ce qui flotte au-dessus.",
    swatches: [
      { token: "--stage", role: "Fond de page, champs, code" },
      { token: "--stage-lift", role: "Panneaux et cartes" },
      { token: "--stage-soft", role: "Zones secondaires" },
      { token: "--stage-float", role: "Menus et dialogues" },
      { token: "--line", role: "Filets" },
      { token: "--rail", role: "Rails et bordures de champs" },
    ],
  },
  {
    title: "Encre",
    description: "Trois niveaux de texte, tous au-dessus de 4,5:1.",
    swatches: [
      { token: "--paper", role: "Titres" },
      { token: "--copy", role: "Texte courant" },
      { token: "--quiet", role: "Détails, aides" },
    ],
  },
];

const signals: { name: string; role: string; ink: string; line: string; fill: string }[] = [
  {
    name: "Menthe",
    role: "Agir, résolu. En fond : ce qui est sélectionné",
    ink: "--arrival",
    line: "--arrival-line",
    fill: "--arrival-fill",
  },
  {
    name: "Miel",
    role: "Reconnaissance : +1, expérience validée",
    ink: "--honey",
    line: "--honey-line",
    fill: "--honey-fill",
  },
  {
    name: "Glacier",
    role: "Information, en attente, en cours",
    ink: "--ice",
    line: "--ice-line",
    fill: "--ice-fill",
  },
  {
    name: "Corail",
    role: "Urgent, destructif, erreur",
    ink: "--coral",
    line: "--coral-line",
    fill: "--coral-fill",
  },
];

function SwatchRow({ token, role }: Swatch) {
  return (
    <li className="flex items-center gap-4 px-5 py-3.5">
      <span
        className="size-10 shrink-0 rounded-md border border-border"
        style={{ background: `var(${token})` }}
      />
      <span className="min-w-0">
        <code className="block text-sm text-foreground">{token}</code>
        <span className="text-meta text-muted-foreground">{role}</span>
      </span>
    </li>
  );
}

export const ColorSwatches: Story = {
  name: "Palette",
  render: () => (
    <div className="p-6">
      <Page>
        <PageHeader
          title="Palette"
          description="La nuit de la landing, et quatre couleurs de signal qui ont chacune un seul rôle."
        />
        <div className="grid gap-8 md:grid-cols-2">
          {groups.map((group) => (
            <section key={group.title} className="flex flex-col gap-4">
              <SectionHeader title={group.title} description={group.description} />
              <ul className="surface-card rows m-0 list-none p-0">
                {group.swatches.map((swatch) => (
                  <SwatchRow key={swatch.token} {...swatch} />
                ))}
              </ul>
            </section>
          ))}
        </div>
        <section className="flex flex-col gap-4">
          <SectionHeader
            title="Signaux"
            description="Chaque signal existe en encre, en filet et en fond, construits de la même façon."
          />
          <ul className="surface-card rows m-0 list-none p-0">
            {signals.map((signal) => (
              <li
                key={signal.name}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4"
              >
                <span className="min-w-0">
                  <span className="block text-subheading" style={{ color: `var(${signal.ink})` }}>
                    {signal.name}
                  </span>
                  <span className="text-meta text-muted-foreground">{signal.role}</span>
                </span>
                <span
                  className="rounded-sm border px-3 py-1.5 text-meta font-[600]"
                  style={{
                    color: `var(${signal.ink})`,
                    borderColor: `var(${signal.line})`,
                    background: `var(${signal.fill})`,
                  }}
                >
                  {signal.ink} · {signal.line} · {signal.fill}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </Page>
    </div>
  ),
};

/** The shared surfaces, with the class that draws each of them. */
export const Surfaces: Story = {
  render: () => (
    <div className="p-6">
      <Page>
        <PageHeader
          title="Surfaces"
          description="Opaques, un filet, une ombre neutre. Rien n’est flou et rien ne grossit au survol."
        />
        <div className="grid gap-x-8 gap-y-10 md:grid-cols-2">
          <div className="surface-card p-6">
            <code className="text-sm text-foreground">surface-card</code>
          </div>
          <div className="surface-card surface-card--arrival p-6">
            <code className="text-sm text-foreground">surface-card--arrival</code>
          </div>
          <div className="offset-frame">
            <div className="surface-card surface-card--raised p-6">
              <code className="text-sm text-foreground">offset-frame + surface-card--raised</code>
            </div>
          </div>
          <div className="surface-card recognition-field p-8">
            <p className="plus-mark m-0 text-[2.6rem]">+1</p>
            <code className="text-sm text-foreground">recognition-field + plus-mark</code>
          </div>
          <ul className="surface-card rows m-0 list-none p-0">
            <li className="px-(--gutter) py-4">
              <code className="text-sm text-foreground">rows</code>
            </li>
            <li className="px-(--gutter) py-4 text-sm text-muted-foreground">
              Le filet s&apos;arrête à la gouttière.
            </li>
          </ul>
          <button type="button" className="surface-card surface-link cursor-pointer p-6 text-left">
            <code className="text-sm text-foreground">surface-link</code>
          </button>
          <pre className="code-well m-0 overflow-x-auto p-5 text-sm">
            <code>code-well</code>
          </pre>
        </div>
      </Page>
    </div>
  ),
};
