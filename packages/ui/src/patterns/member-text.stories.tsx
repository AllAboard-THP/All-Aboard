import type { Meta, StoryObj } from "@storybook/react";

import { MemberText } from "./member-text";
import { patternStoryParameters, withPatternStoryFrame } from "./pattern-story-frame";

const meta = {
  title: "Patterns/MemberText",
  component: MemberText,
  parameters: patternStoryParameters,
  decorators: [withPatternStoryFrame("full")],
  tags: ["autodocs"],
} satisfies Meta<typeof MemberText>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithCode: Story = {
  args: {
    copyLabel: "Copier",
    className: "surface-card max-w-2xl p-(--gutter)",
    text: [
      "Le souci vient des dépendances : `fetchData` modifie `data`, ce qui relance l’effet.",
      "",
      "```javascript",
      "const fetchData = useCallback(async () => {",
      "  setData(await load());",
      "}, []);",
      "```",
      "",
      "Est-ce que ça règle la boucle ?",
    ].join("\n"),
  },
};
