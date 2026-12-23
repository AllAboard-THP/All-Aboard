import type { Meta, StoryObj } from "@storybook/react";

const meta = {
  title: "Foundations/Spacing & Radius",
  parameters: {
    layout: "fullscreen",
  },
  tags: ["autodocs"],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const radii = [
  { name: "rounded-sm · 0,45 rem", role: "Badges, code, petites pièces", className: "rounded-sm" },
  { name: "rounded-md · 0,55 rem", role: "Boutons et champs", className: "rounded-md" },
  { name: "rounded-lg · 0,75 rem", role: "Menus, panneaux internes", className: "rounded-lg" },
  { name: "rounded-xl · 1 rem", role: "Cartes", className: "rounded-xl" },
] as const;

export const RadiusScale: Story = {
  render: () => (
    <div className="mx-auto max-w-3xl space-y-8 p-6">
      <div>
        <h2 className="mb-4 text-heading text-foreground">Rayons</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {radii.map(({ name, role, className }) => (
            <div
              key={name}
              className={`flex h-24 flex-col justify-end border border-rail bg-card p-4 ${className}`}
            >
              <span className="text-label text-foreground">{name}</span>
              <span className="text-meta text-muted-foreground">{role}</span>
            </div>
          ))}
        </div>
      </div>
      <div>
        <h2 className="mb-4 text-heading text-foreground">Espacements courants</h2>
        <div className="space-y-3">
          <div className="flex items-center gap-4">
            <span className="w-16 text-xs text-muted-foreground">gap-2</span>
            <div className="flex gap-2">
              <div className="h-8 w-8 rounded-md bg-arrival-line" />
              <div className="h-8 w-8 rounded-md bg-arrival-line" />
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="w-16 text-xs text-muted-foreground">gap-3</span>
            <div className="flex gap-3">
              <div className="h-8 w-8 rounded-md bg-arrival-line" />
              <div className="h-8 w-8 rounded-md bg-arrival-line" />
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="w-16 text-xs text-muted-foreground">p-6</span>
            <div className="rounded-lg border border-dashed border-border p-6">
              <div className="h-8 w-full max-w-xs rounded-md bg-muted" />
            </div>
          </div>
        </div>
      </div>
    </div>
  ),
};
