import type { Meta, StoryObj } from "@storybook/react";

import { Avatar, AvatarFallback } from "../components/avatar";
import { Badge } from "../components/badge";
import { Button } from "../components/button";
import { Page, PageHeader } from "../components/page-header";
import { SubjectCell } from "../components/subject";
import { useMvpPatternLabels } from "../i18n/storybook-locale";
import { patternStoryParameters } from "./pattern-story-frame";

const meta = {
  title: "Patterns/PageHeader",
  component: PageHeader,
  parameters: patternStoryParameters,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="p-6">
        <Page>
          <Story />
        </Page>
      </div>
    ),
  ],
} satisfies Meta<typeof PageHeader>;

export default meta;

type Story = StoryObj<typeof meta>;

function FeedHeroStory() {
  const labels = useMvpPatternLabels().pageHeader;

  return (
    <PageHeader
      title={labels.feedTitle}
      description={labels.feedDescription}
      actions={<Button>{labels.feedCta}</Button>}
    />
  );
}

function MentorHeroStory() {
  const labels = useMvpPatternLabels().pageHeader;

  return <PageHeader title={labels.mentorTitle} description={labels.mentorDescription} />;
}

function DetailHeroStory() {
  const labels = useMvpPatternLabels();

  return (
    <PageHeader
      back={
        <a href="#feed">
          {labels.emptyState.backToFeed}
        </a>
      }
      title={labels.pageHeader.detailTitle}
      meta={
        <>
          <span>{labels.pageHeader.detailMeta}</span>
          <Badge variant="destructive">Urgent</Badge>
        </>
      }
    />
  );
}

export const FeedHero: Story = {
  args: { title: "" },
  render: () => <FeedHeroStory />,
};

export const MentorHero: Story = {
  args: { title: "" },
  render: () => <MentorHeroStory />,
};

export const DetailHero: Story = {
  args: { title: "" },
  render: () => <DetailHeroStory />,
};

export const SubjectHero: Story = {
  args: {
    title: "PostgreSQL",
    description: "Requêtes, index, modélisation et migrations.",
    leading: <SubjectCell label="PG" icon="database" color="#60a5fa" lit />,
    meta: <span>12 demandes</span>,
  },
};

export const ProfileHero: Story = {
  args: {
    title: "Alice Dev",
    description: "Mentor, web et API.",
    leading: (
      <Avatar className="size-16">
        <AvatarFallback>AD</AvatarFallback>
      </Avatar>
    ),
    actions: <Button variant="outline">Envoyer un message</Button>,
  },
};
