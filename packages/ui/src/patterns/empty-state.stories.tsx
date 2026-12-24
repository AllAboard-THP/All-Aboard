import type { Meta, StoryObj } from "@storybook/react";

import { Button } from "../components/button";
import { EmptyState } from "../components/empty-state";
import { useMvpPatternLabels } from "../i18n/storybook-locale";
import { patternStoryParameters, withPatternStoryFrame } from "./pattern-story-frame";

const meta = {
  title: "Patterns/EmptyState",
  parameters: patternStoryParameters,
  decorators: [withPatternStoryFrame("full")],
  tags: ["autodocs"],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

function FeedEmptyStory() {
  const labels = useMvpPatternLabels().emptyState;

  return (
    <EmptyState
      title={labels.feedTitle}
      description={labels.feedDescription}
      action={<Button variant="outline">{labels.feedCta}</Button>}
    />
  );
}

function ResponsesEmptyStory() {
  const labels = useMvpPatternLabels().emptyState;

  return (
    <EmptyState title={labels.responsesTitle} description={labels.responsesDescription} />
  );
}

function NotFoundStory() {
  const labels = useMvpPatternLabels().emptyState;

  return (
    <EmptyState
      title={labels.notFoundTitle}
      description={
        <>
          {labels.notFoundDescriptionBefore}{" "}
          <span className="whitespace-nowrap">
            <code className="text-foreground">{labels.notFoundId}</code>
            {labels.notFoundDescriptionAfter}
          </span>
        </>
      }
      action={<Button variant="outline">{labels.backToFeed}</Button>}
    />
  );
}

function MentorFeedEmptyStory() {
  const labels = useMvpPatternLabels().emptyState;

  return (
    <EmptyState title={labels.mentorFeedTitle} description={labels.mentorFeedDescription} />
  );
}

export const FeedEmpty: Story = {
  render: () => <FeedEmptyStory />,
};

export const ResponsesEmpty: Story = {
  render: () => <ResponsesEmptyStory />,
};

export const NotFound: Story = {
  render: () => <NotFoundStory />,
};

export const MentorFeedEmpty: Story = {
  render: () => <MentorFeedEmptyStory />,
};
