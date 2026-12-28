import type { Meta, StoryObj } from "@storybook/react";

import { Badge } from "./badge";

const meta = {
  title: "Components/Badge",
  component: Badge,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "secondary",
        "destructive",
        "outline",
        "honey",
        "info",
        "count",
        "ghost",
        "link",
      ],
    },
  },
} satisfies Meta<typeof Badge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    children: "Badge",
  },
};

export const Secondary: Story = {
  args: {
    variant: "secondary",
    children: "mentor",
  },
};

export const Outline: Story = {
  args: {
    variant: "outline",
    children: "rails",
  },
};

export const Destructive: Story = {
  args: {
    variant: "destructive",
    children: "urgent",
  },
};

/** A state is a word in its colour, without a box. Honey is recognition only. */
export const Honey: Story = {
  args: {
    variant: "honey",
    children: "Expérience validée",
  },
};

/** Neutral information: pending, in progress. */
export const Info: Story = {
  args: {
    variant: "info",
    children: "En attente",
  },
};

export const TagList: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2 p-4">
      <Badge variant="secondary">mentor</Badge>
      <Badge variant="outline">rails</Badge>
      <Badge variant="outline">postgres</Badge>
    </div>
  ),
};

export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2 p-4">
      <Badge variant="default">default</Badge>
      <Badge variant="secondary">secondary</Badge>
      <Badge variant="outline">outline</Badge>
      <Badge variant="destructive">destructive</Badge>
      <Badge variant="info">info</Badge>
      <Badge variant="honey">honey</Badge>
      <Badge variant="count">3</Badge>
    </div>
  ),
};
