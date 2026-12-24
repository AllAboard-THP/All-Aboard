import type { Meta, StoryObj } from "@storybook/react";

import { HoneycombCell, SubjectCell, SubjectTag } from "./subject";

const meta = {
  title: "Components/Subject",
  component: SubjectCell,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "Une matière est une alvéole du ruban. Toutes partagent la même couleur ; `lit` donne la sienne à la matière de la page, et `level` éclaire l’alvéole selon son activité. Dans « Explorer », l’alvéole contient le nombre de demandes. `icon` reçoit le nom enregistré avec la matière ; un nom inconnu s’affiche en lettres.",
      },
    },
  },
  tags: ["autodocs"],
} satisfies Meta<typeof SubjectCell>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Cells: Story = {
  args: { label: "PG" },
  render: () => (
    <div className="flex flex-wrap gap-4">
      <SubjectCell label="JS" color="#facc15" level={1} />
      <SubjectCell label="RR" icon="train" color="#f87171" level={0.6} />
      <SubjectCell label="PG" icon="database" color="#60a5fa" level={0.3} />
      <SubjectCell label="GT" icon="git" color="#fb923c" />
      <SubjectCell label="PG" icon="database" color="#60a5fa" lit />
      <HoneycombCell level={0.7}>
        <span className="text-[1.05rem] font-[560] tabular-nums">5</span>
      </HoneycombCell>
      <HoneycombCell open />
    </div>
  ),
};

export const Tags: Story = {
  args: { label: "PG" },
  render: () => (
    <div className="flex flex-wrap gap-6">
      <SubjectTag name="Ruby on Rails" />
      <SubjectTag name="PostgreSQL" />
    </div>
  ),
};
