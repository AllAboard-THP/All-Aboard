import type { Meta, StoryObj } from "@storybook/react";
import { XIcon } from "lucide-react";

import { Button } from "./button";
import { SearchField } from "./search-field";

const meta = {
  title: "Components/SearchField",
  component: SearchField,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Champ de recherche : les mots et, dans le même cadre, le bouton qui les envoie (`submitLabel`) ou qui les efface (`children`). Sur un téléphone, le bouton d’envoi ne garde que l’icône.",
      },
    },
  },
  tags: ["autodocs"],
  args: { "aria-label": "Rechercher", placeholder: "Titre, tag ou contenu…" },
  render: (args) => (
    <form role="search" className="max-w-xl" onSubmit={(event) => event.preventDefault()}>
      <SearchField {...args} />
    </form>
  ),
} satisfies Meta<typeof SearchField>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithSubmit: Story = {
  args: { submitLabel: "Rechercher" },
};

export const FiltersAsYouType: Story = {
  args: {
    defaultValue: "useEffect",
    children: (
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Effacer la recherche">
        <XIcon />
      </Button>
    ),
  },
};
