import type { HelpRequest } from "@allaboard/types";

import { Badge } from "@allaboard/ui/components/badge";
import { Node, Row, RowFooter, RowMeta, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { readableAuthor } from "@/components/features/author-profile-link";
import { PostSocialActions } from "@/components/features/post-social-actions";
import { Link } from "@/i18n/navigation";
import { excerpt } from "@/lib/excerpt";
import {
  feedHref,
  FEED_DEFAULT_LIMIT,
} from "@/lib/feed-search-params";

export type PostCardLabels = {
  author: (authorId: string) => string;
  formatDate: (iso: string) => string;
  responsesCount: (count: number) => string;
  likesCount: (count: number) => string;
  urgent: string;
  resolved: string;
  /** Open, with at least one reply. */
  inDiscussion: string;
  filterByTagAria: (tag: string) => string;
  forProject: (title: string) => string;
};

type Props = {
  item: HelpRequest;
  labels: PostCardLabels;
  /** Shorter layout for sidebar widgets. */
  compact?: boolean;
  /** Like / bookmark controls (feed, detail, personal lists). */
  showSocialActions?: boolean;
  socialLoginReturnPath?: string;
  defaultBookmarked?: boolean;
};

/**
 * One help request in a list: ring in the colour of the subject (filled once
 * solved), question, author, state on the right. The list draws the panel.
 */
export function PostCard({
  item,
  labels,
  compact = false,
  showSocialActions = false,
  socialLoginReturnPath,
  defaultBookmarked,
}: Props) {
  const author = readableAuthor(item);
  const bodyPreview = compact ? "" : excerpt(item.body, 220);
  const tags = compact ? [] : (item.tags ?? []);
  const resolved = item.status === "resolved";
  const inDiscussion = !resolved && (item.responsesCount ?? 0) > 0;

  return (
    <Row
      as="article"
      className={compact ? "py-4" : undefined}
      data-testid={compact ? "post-card-compact" : "post-card"}
      node={<Node on={resolved} />}
      status={
        resolved ? labels.resolved
        : inDiscussion ? labels.inDiscussion
        : undefined
      }
      head={
        item.urgent || item.subject || tags.length > 0 ? (
          // On a phone one line only: a tag that does not fit is left out, never cut.
          <RowMeta className="mb-1 max-sm:h-[1.45em] max-sm:overflow-hidden max-sm:whitespace-nowrap">
            {item.urgent ? <Badge variant="destructive">{labels.urgent}</Badge> : null}
            {item.subject ? <b>{item.subject.name}</b> : null}
            {tags.map((tag) => (
              <Link
                key={tag}
                href={feedHref({
                  page: 1,
                  limit: FEED_DEFAULT_LIMIT,
                  tag,
                })}
                aria-label={labels.filterByTagAria(tag)}
              >
                #{tag}
              </Link>
            ))}
          </RowMeta>
        ) : undefined
      }
      footer={
        <RowFooter
          meta={
            <>
              {author ? <span>{labels.author(author)}</span> : null}
              <span>{labels.formatDate(item.createdAt)}</span>
              {item.project ? (
                <Link
                  href={`/projects/${item.project.id}`}
                  data-testid="post-card-project"
                >
                  {labels.forProject(item.project.title)}
                </Link>
              ) : null}
              {item.responsesCount !== undefined ? (
                <Link href={`/requests/${item.id}`}>
                  {labels.responsesCount(item.responsesCount)}
                </Link>
              ) : null}
              {item.likesCount !== undefined && !showSocialActions ? (
                <span>{labels.likesCount(item.likesCount)}</span>
              ) : null}
            </>
          }
        >
          {showSocialActions ? (
            <PostSocialActions
              helpRequestId={item.id}
              initialLikesCount={item.likesCount ?? 0}
              defaultBookmarked={defaultBookmarked}
              loginReturnPath={socialLoginReturnPath ?? `/requests/${item.id}`}
              compact
            />
          ) : null}
        </RowFooter>
      }
    >
      <RowTitle as={compact ? "h3" : "h2"} className={compact ? "text-[0.95rem]" : undefined}>
        <Link href={`/requests/${item.id}`}>{typesetTitle(item.title)}</Link>
      </RowTitle>
      {bodyPreview ? <RowText>{bodyPreview}</RowText> : null}
    </Row>
  );
}
