import type { Meta, StoryObj } from "@storybook/react";

import { SailMark } from "./sail-mark";

const meta = {
  title: "Components/SailMark",
  component: SailMark,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "Les deux voiles du logo en trait menthe, comme le ruban les dessine à la fin de la landing. Dans l’application : messagerie sans conversation ouverte. Décoratif : ne remplace jamais le logo.",
      },
    },
  },
  tags: ["autodocs"],
} satisfies Meta<typeof SailMark>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { className: "h-20 w-auto" },
};
