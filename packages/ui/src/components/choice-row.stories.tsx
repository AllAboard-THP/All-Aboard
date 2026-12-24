import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";

import { Button } from "./button";
import { ChoiceRow } from "./choice-row";

const meta = {
  title: "Components/ChoiceRow",
  component: ChoiceRow,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Des filtres côte à côte. Ils passent à la ligne quand il y a de la place et défilent sur un téléphone.",
      },
    },
  },
  tags: ["autodocs"],
} satisfies Meta<typeof ChoiceRow>;

export default meta;

type Story = StoryObj<typeof meta>;

const subjects = ["JavaScript", "Rails", "PostgreSQL", "Cybersécurité", "DevOps", "Python"];

function SubjectFilterStory() {
  const [selected, setSelected] = useState("Rails");
  return (
    <ChoiceRow role="group" aria-label="Filtrer par matière">
      {subjects.map((name) => (
        <Button
          key={name}
          variant="choice"
          size="sm"
          aria-pressed={selected === name}
          onClick={() => setSelected(name)}
        >
          {name}
        </Button>
      ))}
    </ChoiceRow>
  );
}

export const SubjectFilter: Story = {
  render: () => <SubjectFilterStory />,
};
