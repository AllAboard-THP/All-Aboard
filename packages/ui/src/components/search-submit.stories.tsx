import type { Meta, StoryObj } from "@storybook/react";

import { Input } from "./input";
import { SearchSubmit } from "./search-submit";

const meta = {
  title: "Components/SearchSubmit",
  component: SearchSubmit,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Bouton d’un champ de recherche. Sur un téléphone, il ne garde que l’icône : le champ reste lisible.",
      },
    },
  },
  tags: ["autodocs"],
} satisfies Meta<typeof SearchSubmit>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { label: "Rechercher" },
  render: (args) => (
    <form role="search" className="flex max-w-xl gap-2" onSubmit={(event) => event.preventDefault()}>
      <Input type="search" aria-label="Rechercher" placeholder="Rechercher titre, tag, contenu…" />
      <SearchSubmit {...args} />
    </form>
  ),
};
