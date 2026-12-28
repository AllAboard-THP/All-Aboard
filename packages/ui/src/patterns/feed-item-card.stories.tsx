import type { Meta, StoryObj } from "@storybook/react";

import { Badge } from "../components/badge";
import { Node, Row, Rows } from "../components/rows";
import { SubjectTag } from "../components/subject";
import { patternStoryParameters, withPatternStoryFrame } from "./pattern-story-frame";

const meta = {
  title: "Patterns/FeedItemCard",
  parameters: patternStoryParameters,
  decorators: [withPatternStoryFrame()],
  tags: ["autodocs"],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Rows className="w-[min(90vw,46rem)]">
      <li>
        <Row
          as="article"
          node={<Node />}
          status="2 réponses"
          footer={
            <div className="flex flex-wrap items-center gap-2">
              <SubjectTag name="DevOps" />
              <Badge variant="secondary">mentor</Badge>
              <Badge variant="outline">turborepo</Badge>
            </div>
          }
        >
          <h3 className="m-0 text-subheading transition-colors duration-300 hover:text-primary">
            Comment structurer un monorepo Turborepo ?
          </h3>
          <p className="mt-1 mb-0 text-meta text-muted-foreground">bob, 26 mai 2026, 14:30</p>
        </Row>
      </li>
    </Rows>
  ),
};

export const WithoutTags: Story = {
  render: () => (
    <Rows className="w-[min(90vw,46rem)]">
      <li>
        <Row as="article" node={<Node on />} status="Résolu">
          <h3 className="m-0 text-subheading">Problème de connexion PostgreSQL</h3>
          <p className="mt-1 mb-0 text-meta text-muted-foreground">alice, 25 mai 2026, 09:15</p>
        </Row>
      </li>
    </Rows>
  ),
};

export const HoverFocus: Story = {
  render: () => (
    <Rows className="w-[min(90vw,46rem)]">
      <li>
        <Row as="article" node={<Node />}>
          <h3 className="m-0 text-subheading">
            <a
              href="#feed-item"
              className="text-foreground transition-colors duration-300 hover:text-primary"
            >
              Titre avec focus clavier visible
            </a>
          </h3>
          <p className="mt-1 mb-0 text-meta text-muted-foreground">
            Le titre passe à la menthe au survol et garde un contour au clavier.
          </p>
        </Row>
      </li>
    </Rows>
  ),
};
