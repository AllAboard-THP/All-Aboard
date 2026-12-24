import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";

import { Button } from "../components/button";
import { PageHeader } from "../components/page-header";

const meta = {
  title: "Foundations/Motion",
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const durations = [
  { token: "--motion-duration-fast", role: "Menus, cases, navigation" },
  { token: "--motion-duration-normal", role: "Boutons, filets, volets" },
  { token: "--motion-duration-slow", role: "Arrivée d’une page, barre latérale" },
] as const;

export const Transitions: Story = {
  render: () => (
    <div className="w-full max-w-md space-y-6 p-6">
      <p className="m-0 text-sm text-muted-foreground">
        Durées définies dans <code className="text-foreground">globals.css</code>. Tout est coupé
        avec <code className="text-foreground">prefers-reduced-motion</code>.
      </p>
      {durations.map(({ token, role }) => (
        <div key={token} className="space-y-2">
          <p className="m-0 text-meta text-muted-foreground">
            <code className="text-foreground">{token}</code> {role}
          </p>
          <button
            type="button"
            className="surface-card surface-link w-full cursor-pointer px-4 py-3 text-left text-sm hover:bg-accent"
            style={{ transitionDuration: `var(${token})` }}
          >
            Survolez pour voir la transition
          </button>
        </div>
      ))}
    </div>
  ),
};

function HoneyReflectionStory() {
  const [run, setRun] = useState(0);
  return (
    <div className="flex w-[min(90vw,40rem)] flex-col items-start gap-6 p-6">
      <PageHeader
        key={run}
        className="w-full"
        title="Mes compétences validées"
        description="Un reflet de miel traverse le titre et son filet, une seule fois, à l’arrivée de la page."
      />
      <Button variant="outline" onClick={() => setRun((value) => value + 1)}>
        Rejouer
      </Button>
    </div>
  );
}

/** The one signature moment of a page. */
export const HoneyReflection: Story = {
  render: () => <HoneyReflectionStory />,
};
