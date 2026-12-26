import type { Meta, StoryObj } from "@storybook/react";

import { Label } from "./label";
import { NativeCheck } from "./native-check";
import { NativeSelect } from "./native-select";

const meta = {
  title: "Components/NativeFields",
  component: NativeSelect,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "Contrôles du navigateur dans la palette. Clavier, validation et envoi du formulaire restent natifs.",
      },
    },
  },
  tags: ["autodocs"],
} satisfies Meta<typeof NativeSelect>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Select: Story = {
  render: () => (
    <div className="flex w-72 flex-col gap-2">
      <Label htmlFor="native-level">Niveau</Label>
      <NativeSelect id="native-level" defaultValue="debutant">
        <option value="debutant">Débutant</option>
        <option value="intermediaire">Intermédiaire</option>
        <option value="avance">Avancé</option>
      </NativeSelect>
    </div>
  ),
};

export const CheckboxAndRadio: Story = {
  render: () => (
    <div className="flex flex-col gap-3 text-sm">
      <label className="flex items-center gap-2.5">
        <NativeCheck defaultChecked /> Demande urgente
      </label>
      <label className="flex items-center gap-2.5">
        <NativeCheck type="radio" name="visibility" defaultChecked /> Profil public
      </label>
      <label className="flex items-center gap-2.5">
        <NativeCheck type="radio" name="visibility" /> Profil privé
      </label>
      <label className="flex items-center gap-2.5 text-muted-foreground">
        <NativeCheck disabled /> Indisponible
      </label>
    </div>
  ),
};
