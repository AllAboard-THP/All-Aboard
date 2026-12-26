import type { Meta, StoryObj } from "@storybook/react";

import { Button } from "./button";

const meta = {
  title: "Components/Button",
  component: Button,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "soft", "outline", "secondary", "ghost", "destructive", "link", "choice"],
    },
    size: {
      control: "select",
      options: ["default", "xs", "sm", "lg", "cta", "icon"],
    },
  },
} satisfies Meta<typeof Button>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    children: "Button",
  },
};

export const Destructive: Story = {
  args: {
    variant: "destructive",
    children: "Delete",
  },
};

/** Main action of one row, when a list holds many of them. */
export const Soft: Story = {
  args: {
    variant: "soft",
    children: "Accepter",
  },
};

export const Outline: Story = {
  args: {
    variant: "outline",
    children: "Outline",
  },
};

export const Secondary: Story = {
  args: {
    variant: "secondary",
    children: "Secondary",
  },
};

export const Ghost: Story = {
  args: {
    variant: "ghost",
    children: "Ghost",
  },
};

export const Link: Story = {
  args: {
    variant: "link",
    children: "Link",
  },
};

/** Its selected look follows `aria-pressed`, `aria-current` or `aria-selected`. */
export const Choice: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2 p-4">
      <Button variant="choice" size="sm" aria-pressed>
        Toutes
      </Button>
      <Button variant="choice" size="sm" aria-pressed={false}>
        En attente
      </Button>
      <Button variant="choice" size="sm" aria-pressed={false}>
        Résolues
      </Button>
    </div>
  ),
};

/** Only for the one action of a sign-in or sign-up screen. */
export const CallToAction: Story = {
  args: {
    size: "cta",
    children: "Créer un compte",
  },
};

export const Small: Story = {
  args: {
    size: "sm",
    children: "Small",
  },
};

export const Large: Story = {
  args: {
    size: "lg",
    children: "Large",
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    children: "Disabled",
  },
};

export const Loading: Story = {
  args: {
    disabled: true,
    children: "Envoi…",
  },
};

export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3 p-4">
      <Button variant="default">Default</Button>
      <Button variant="soft">Soft</Button>
      <Button variant="destructive">Destructive</Button>
      <Button variant="outline">Outline</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="link">Link</Button>
      <Button variant="quiet">Quiet</Button>
    </div>
  ),
};

/** The state comes from the attribute, not from a class. */
export const Choices: Story = {
  render: () => (
    <div className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="choice" size="sm" aria-pressed>
          Récents
        </Button>
        <Button variant="choice" size="sm" aria-pressed={false}>
          Les plus soutenus
        </Button>
      </div>
      <div className="flex flex-wrap gap-x-4.5">
        <Button variant="choiceText" size="sm" aria-pressed>
          Toutes les compétences
        </Button>
        <Button variant="choiceText" size="sm" aria-pressed={false}>
          Docker
        </Button>
        <Button variant="choiceText" size="sm" aria-pressed={false}>
          React
        </Button>
      </div>
    </div>
  ),
};
