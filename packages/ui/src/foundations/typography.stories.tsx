import type { Meta, StoryObj } from "@storybook/react";

import { Page, PageHeader } from "../components/page-header";

const meta = {
  title: "Foundations/Typography",
  parameters: {
    layout: "fullscreen",
  },
  tags: ["autodocs"],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** One step per role: size, line height, tracking and weight travel together. */
const scale = [
  { name: "text-display", className: "text-display", sample: "Demande de l’aide." },
  { name: "text-title", className: "text-title", sample: "Feed communautaire" },
  { name: "text-heading", className: "text-heading", sample: "Réponses de la communauté" },
  { name: "text-subheading", className: "text-subheading", sample: "Comment structurer un monorepo ?" },
  {
    name: "text-lead",
    className: "text-lead text-copy",
    sample: "Parcourez les demandes d’aide publiées par la communauté.",
  },
  { name: "text-label", className: "text-label", sample: "Titre de la demande" },
  { name: "text-meta", className: "text-meta text-muted-foreground", sample: "Bob, 26 mai 2026 à 14:30" },
] as const;

export const Scale: Story = {
  render: () => (
    <div className="p-6">
      <Page>
        <PageHeader
          title="Typographie"
          description="L’échelle de la landing. Une classe par rôle, jamais une taille au cas par cas."
        />
        <ul className="surface-card rows m-0 list-none p-0">
          {scale.map(({ name, className, sample }) => (
            <li
              key={name}
              className="grid items-baseline gap-x-8 gap-y-2 px-(--gutter) py-5 md:grid-cols-[9rem_minmax(0,1fr)]"
            >
              <code className="text-meta text-muted-foreground">{name}</code>
              <span className={className}>{sample}</span>
            </li>
          ))}
        </ul>
        <p className="m-0 text-copy">
          Un <span className="link">lien</span> garde son soulignement menthe. Un extrait comme{" "}
          <code className="rounded-sm bg-secondary px-1.5 py-0.5 text-primary">/feed</code> reste dans
          la ligne.
        </p>
      </Page>
    </div>
  ),
};
