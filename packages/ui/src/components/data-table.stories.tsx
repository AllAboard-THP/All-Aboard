import type { Meta, StoryObj } from "@storybook/react";

import { Badge } from "./badge";
import { Button } from "./button";
import { DataTable } from "./data-table";

const meta = {
  title: "Components/DataTable",
  component: DataTable,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof DataTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <div className="surface-card max-w-4xl py-2">
      <DataTable>
        <thead>
          <tr>
            <th>Nom</th>
            <th>E-mail</th>
            <th>Rôle</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Bob Dev</td>
            <td>bob@example.com</td>
            <td>
              <Badge variant="outline">Étudiant</Badge>
            </td>
            <td>
              <Button variant="quiet" size="xs" className="text-meta">
                Promouvoir mentor
              </Button>
            </td>
          </tr>
          <tr>
            <td>Admin Dev</td>
            <td>admin@example.com</td>
            <td>
              <Badge>Administrateur</Badge>
            </td>
            <td>
              <Button variant="quiet" size="xs" className="text-meta">
                Retirer admin
              </Button>
            </td>
          </tr>
        </tbody>
      </DataTable>
    </div>
  ),
};
