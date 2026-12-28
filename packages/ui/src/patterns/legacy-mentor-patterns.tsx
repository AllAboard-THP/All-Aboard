"use client";

import { useState } from "react";

import { Button } from "../components/button";
import { Panel, PanelNote } from "../components/panel";
import { Node, Row, RowFooter, RowMeta, Rows, RowText, RowTitle } from "../components/rows";
import { Stat, StatStrip } from "../components/stat-strip";
import {
  legacyLabelsFr,
  type LegacyLabels,
} from "../i18n/legacy-labels";
import {
  legacyMentorDashboard,
  type MentorDashboardFixture,
  type MentorHelpPost,
  type MentorPendingResource,
} from "./fixtures/legacy-mentor";
import { legacyDemoToast } from "./legacy-story-feedback";

export function MentorStatsGrid({
  fixture = legacyMentorDashboard,
  labels = legacyLabelsFr,
  className,
}: {
  fixture?: MentorDashboardFixture;
  labels?: LegacyLabels;
  className?: string;
}) {
  return (
    <StatStrip className={className}>
      <Stat value={fixture.publishedCount} label={labels.mentor.statsPublished} />
      <Stat
        value={fixture.pendingCount}
        label={labels.mentor.statsPending}
        active={fixture.pendingCount > 0}
      />
      <Stat
        value={fixture.helpCount}
        label={labels.mentor.statsHelp}
        active={fixture.helpCount > 0}
      />
    </StatStrip>
  );
}

export function MentorHelpPanel({
  posts: initialPosts = legacyMentorDashboard.helpPosts,
  labels = legacyLabelsFr,
  className,
}: {
  posts?: MentorHelpPost[];
  labels?: LegacyLabels;
  className?: string;
}) {
  const [posts, setPosts] = useState(initialPosts);

  return (
    <Panel title={labels.mentor.helpPanelTitle} status={posts.length || undefined} className={className}>
      {posts.length > 0 ? (
        <Rows bare>
          {posts.map((post) => (
            <li key={post.id}>
              <Row
                node={<Node />}
                head={
                  <RowMeta className="mb-1">
                    <b>{post.subjectName}</b>
                  </RowMeta>
                }
                footer={
                  <RowFooter
                    meta={
                      <>
                        <span>{post.authorName}</span>
                        <span>{post.timeAgo}</span>
                      </>
                    }
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="soft"
                      onClick={() => {
                        setPosts((items) => items.filter((item) => item.id !== post.id));
                        legacyDemoToast(labels.mentor.helpCta);
                      }}
                    >
                      {labels.mentor.helpCta}
                    </Button>
                  </RowFooter>
                }
              >
                <RowTitle as="h3">{post.title}</RowTitle>
                <RowText className="line-clamp-2">{post.excerpt}</RowText>
              </Row>
            </li>
          ))}
        </Rows>
      ) : (
        <PanelNote>{labels.mentor.helpEmpty}</PanelNote>
      )}
    </Panel>
  );
}

export function MentorValidationPanel({
  resources: initialResources = legacyMentorDashboard.pendingResources,
  labels = legacyLabelsFr,
  className,
}: {
  resources?: MentorPendingResource[];
  labels?: LegacyLabels;
  className?: string;
}) {
  const [resources, setResources] = useState(initialResources);

  const review = (id: string, message: string) => {
    setResources((items) => items.filter((item) => item.id !== id));
    legacyDemoToast(message);
  };

  return (
    <Panel title={labels.mentor.validationPanelTitle} status={resources.length || undefined} className={className}>
      {resources.length > 0 ? (
        <Rows bare>
          {resources.map((resource) => (
            <li key={resource.id}>
              <Row
                node={<Node />}
                head={
                  <RowMeta className="mb-1">
                    <b>{resource.subjectName}</b>
                    {resource.tags.map((tag) => (
                      <span key={tag}>#{tag}</span>
                    ))}
                  </RowMeta>
                }
                footer={
                  <RowFooter
                    meta={
                      <>
                        <span>{resource.authorName}</span>
                        <span>
                          {labels.mentor.submittedPrefix} {resource.timeAgo}
                        </span>
                      </>
                    }
                  >
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="soft"
                        onClick={() => review(resource.id, labels.mentor.approve)}
                      >
                        {labels.mentor.approve}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="quiet"
                        onClick={() => review(resource.id, labels.mentor.reject)}
                      >
                        {labels.mentor.reject}
                      </Button>
                    </div>
                  </RowFooter>
                }
              >
                <RowTitle as="h3">{resource.title}</RowTitle>
                <RowText className="line-clamp-2">{resource.excerpt}</RowText>
              </Row>
            </li>
          ))}
        </Rows>
      ) : (
        <PanelNote>{labels.mentor.validationEmpty}</PanelNote>
      )}
    </Panel>
  );
}
