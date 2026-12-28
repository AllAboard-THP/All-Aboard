import type { Meta, StoryObj } from "@storybook/react";

import { Stat, StatStrip } from "./stat-strip";

const meta = {
  title: "Components/StatStrip",
  component: StatStrip,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Des compteurs sur une ligne de texte, sans boîte. `active` n’éclaire que celui qui attend une action.",
      },
    },
  },
  tags: ["autodocs"],
} satisfies Meta<typeof StatStrip>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <StatStrip className="max-w-3xl">
      <Stat value={12} label="Demandes publiées" />
      <Stat value={34} label="Réponses" />
      <Stat value={3} label="À traiter" active />
    </StatStrip>
  ),
};
