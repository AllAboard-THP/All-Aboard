import type { Meta, StoryObj } from "@storybook/react";

import { PlusOnes } from "./plus-ones";
import { Recognition } from "./recognition";
import { Node, Row, RowMeta, Rows, RowTitle } from "./rows";

const meta = {
  title: "Components/Recognition",
  component: Recognition,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Le panneau « Ce que tu transmets compte aussi » de la landing. Le miel ne sert qu’ici et sur les +1.",
      },
    },
  },
  tags: ["autodocs"],
} satisfies Meta<typeof Recognition>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Profile: Story = {
  render: () => (
    <div className="flex max-w-3xl flex-col gap-4">
      <Recognition figure={<PlusOnes figure text="+4" />}>
        <h2 className="text-heading m-0">Compétences validées</h2>
        <p className="mt-1.5 mb-0 text-sm text-copy">
          Des +1 donnés par les membres que cette personne a aidés.
        </p>
      </Recognition>
      <Rows>
        <li>
          <Row
            node={<Node on color="var(--honey)" />}
            head={<RowTitle as="h3">React</RowTitle>}
            status={<PlusOnes className="text-[1.35rem]" text="+3" />}
          >
            <RowMeta className="mt-1">
              <span>Bob Dev</span>
              <span>20 déc. 2026</span>
            </RowMeta>
          </Row>
        </li>
        <li>
          <Row
            node={<Node on color="var(--honey)" />}
            head={<RowTitle as="h3">SQL</RowTitle>}
            status={<PlusOnes className="text-[1.35rem]" text="+1" />}
          />
        </li>
      </Rows>
    </div>
  ),
};

export const Project: Story = {
  render: () => (
    <Recognition className="max-w-3xl" figure={<PlusOnes figure text="+3" />}>
      <h2 className="text-heading m-0">3 membres soutiennent ce projet</h2>
      <RowMeta className="mt-1.5">
        <span>React +2</span>
        <span>SQL +1</span>
      </RowMeta>
    </Recognition>
  ),
};

/** Without a +1 the panel stays, the figure is quiet. */
export const Nothing: Story = {
  render: () => (
    <Recognition className="max-w-3xl" figure={<PlusOnes figure text="Aucun +1" />}>
      <h2 className="text-heading m-0">Compétences validées</h2>
    </Recognition>
  ),
};
