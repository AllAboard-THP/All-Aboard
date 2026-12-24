import type { Meta, StoryObj } from "@storybook/react";

import { Badge } from "./badge";
import { Button } from "./button";
import { Node, Row, RowFooter, RowMeta, Rows, RowText, RowTitle } from "./rows";

const meta = {
  title: "Components/Rows",
  component: Rows,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Une liste d’éléments semblables : un seul panneau, des lignes séparées par des filets. À préférer à une carte par élément.",
      },
    },
  },
  tags: ["autodocs"],
} satisfies Meta<typeof Rows>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Rows className="max-w-3xl">
      <li>
        <Row
          as="article"
          node={<Node />}
          status="En discussion"
          head={
            <RowMeta className="mb-1">
              <Badge variant="destructive">Urgent</Badge>
              <b>Ruby on Rails</b>
              <span>#formulaires</span>
            </RowMeta>
          }
          footer={
            <RowFooter
              meta={
                <>
                  <span>Par Sarah</span>
                  <span>23 déc., 13:51</span>
                  <span>2 réponses</span>
                </>
              }
            >
              <Button size="sm" variant="soft">
                Aider
              </Button>
            </RowFooter>
          }
        >
          <RowTitle as="h3">Mon formulaire renvoie toujours une erreur 422</RowTitle>
          <RowText>
            Les paramètres arrivent bien dans les logs, mais rien n’est enregistré.
          </RowText>
        </Row>
      </li>
      <li>
        <Row
          as="article"
          node={<Node on />}
          status="Résolue"
          head={
            <RowMeta className="mb-1">
              <b>PostgreSQL</b>
            </RowMeta>
          }
          footer={
            <RowFooter
              meta={
                <>
                  <span>Par Noah G.</span>
                  <span>9 déc., 09:57</span>
                </>
              }
            />
          }
        >
          <RowTitle as="h3">Pourquoi mon index n’est-il pas utilisé ?</RowTitle>
        </Row>
      </li>
    </Rows>
  ),
};

/** Without a state there is no ring: the title starts on the gutter. */
export const WithoutState: Story = {
  render: () => (
    <Rows className="max-w-3xl">
      <li>
        <Row
          head={<RowTitle as="h3">Cartographie des bornes à vélos</RowTitle>}
          status={<Badge variant="honey">+1</Badge>}
        >
          <RowText>Une carte en direct des bornes disponibles.</RowText>
        </Row>
      </li>
      <li>
        <Row head={<RowTitle as="h3">Comparateur de menus du resto U</RowTitle>} />
      </li>
    </Rows>
  ),
};
