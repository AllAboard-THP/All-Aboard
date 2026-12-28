import type { Meta, StoryObj } from "@storybook/react";

import { Button } from "./button";
import { Panel, PanelNote } from "./panel";
import { Node, Row, Rows } from "./rows";

const meta = {
  title: "Components/Panel",
  component: Panel,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof Panel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithRows: Story = {
  args: { title: "Ressources à valider" },
  render: () => (
    <Panel
      className="max-w-3xl"
      title="Ressources à valider"
      description="Votre avis décide de leur publication."
      status="2 en attente"
    >
      <Rows bare>
        <li>
          <Row node={<Node />}>
            <p className="m-0 text-subheading">Comprendre les closures</p>
          </Row>
        </li>
        <li>
          <Row node={<Node />}>
            <p className="m-0 text-subheading">Écrire une migration sans coupure</p>
          </Row>
        </li>
      </Rows>
    </Panel>
  ),
};

export const WithActions: Story = {
  args: { title: "Migration d’une app Rails 7 vers Rails 8" },
  render: () => (
    <Panel
      className="max-w-3xl"
      title="Migration d’une app Rails 7 vers Rails 8"
      description="Freelance, 1 place prise sur 2"
      actions={
        <Button variant="outline" size="sm">
          Modifier
        </Button>
      }
    >
      <Rows bare>
        <li>
          <Row node={<Node on />}>
            <p className="m-0 text-subheading">Yanis H.</p>
          </Row>
        </li>
      </Rows>
    </Panel>
  ),
};

/** Nothing to list: one line under the title. */
export const Empty: Story = {
  args: { title: "Ressources à valider" },
  render: () => (
    <Panel className="max-w-3xl" title="Ressources à valider">
      <PanelNote>Aucune ressource n&apos;attend votre avis.</PanelNote>
    </Panel>
  ),
};
