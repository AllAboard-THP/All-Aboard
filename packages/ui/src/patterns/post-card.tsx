"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Bookmark,
  ChevronDown,
  Copy,
  Ellipsis,
  Heart,
  Lock,
  MessageCircle,
  Pencil,
  Trash2,
} from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "../components/avatar";
import { Badge } from "../components/badge";
import { Button } from "../components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../components/dropdown-menu";
import {
  postCardLabelsFr,
  type PostCardLabels,
} from "../i18n/post-card-labels";
import { SubjectTag as PlainSubjectTag } from "../components/subject";
import { cn } from "@allaboard/ui/lib/utils";
import { SURFACE_CARD_CLASS } from "./landing-layout";
import { legacyDemoToast } from "./legacy-story-feedback";

export type { PostCardLabels } from "../i18n/post-card-labels";

export type PostCardSubjectTag = {
  name: string;
  accentColor: string;
  icon?: ReactNode;
};

export type PostCardCodeBlock = {
  language: string;
  snippet: string;
};

export type PostCardProps = {
  authorName: string;
  authorAvatarUrl?: string;
  authorInitials?: string;
  postedAt: string;
  educationLevel: string;
  title: string;
  body: string;
  subject: PostCardSubjectTag;
  hashtags?: string[];
  urgent?: boolean;
  code?: PostCardCodeBlock;
  likesCount?: number;
  commentsCount?: number;
  liked?: boolean;
  bookmarked?: boolean;
  showActionsMenu?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  showPrivateMessage?: boolean;
  labels?: PostCardLabels;
  className?: string;
  repliesExpanded?: boolean;
  /** ID of the collapsible thread panel (for aria-controls). */
  repliesPanelId?: string;
  onRepliesClick?: () => void;
  onTitleClick?: () => void;
  onHashtagClick?: (tag: string) => void;
  onSubjectClick?: () => void;
};

function SubjectTag({ subject }: { subject: PostCardSubjectTag }) {
  if (!subject.icon) {
    return <PlainSubjectTag name={subject.name} />;
  }
  return (
    <span className="inline-flex items-center gap-2 text-meta font-[600] text-copy">
      {subject.icon}
      {subject.name}
    </span>
  );
}

/** Code cut into the panel, in mint, as in the landing discussion. */
export function PostCardCodeBlock({
  language,
  snippet,
  copyLabel = postCardLabelsFr.copy,
  className,
}: PostCardCodeBlock & { copyLabel?: string; className?: string }) {
  return (
    <div className={cn("code-well relative overflow-hidden", className)}>
      <div className="flex items-center justify-between px-4 pt-2.5">
        <span className="text-meta text-muted-foreground">{language}</span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="-mr-2 text-muted-foreground"
          onClick={() => {
            void navigator.clipboard.writeText(snippet);
          }}
        >
          <Copy data-icon="inline-start" />
          {copyLabel}
        </Button>
      </div>
      {/* On a phone the lines wrap: nothing to slide sideways to. */}
      <pre className="m-0 overflow-x-auto px-4 pt-1.5 pb-4 text-[0.84rem] leading-relaxed">
        <code className="font-mono whitespace-pre max-sm:break-words max-sm:whitespace-pre-wrap">{snippet}</code>
      </pre>
    </div>
  );
}

export function PostCardActionsMenu({
  canEdit = true,
  canDelete = false,
  labels = postCardLabelsFr,
}: {
  canEdit?: boolean;
  canDelete?: boolean;
  labels?: PostCardLabels;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-foreground"
          aria-label={labels.postActionsAria}
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[150px]">
        {canEdit ? (
          <DropdownMenuItem onSelect={() => legacyDemoToast(labels.edit)}>
            <Pencil data-icon="inline-start" />
            {labels.edit}
          </DropdownMenuItem>
        ) : null}
        {canDelete ? (
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => legacyDemoToast(labels.delete)}
          >
            <Trash2 data-icon="inline-start" />
            {labels.delete}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PostCardBody({
  authorName,
  authorAvatarUrl,
  authorInitials,
  postedAt,
  educationLevel,
  title,
  body,
  subject,
  hashtags = [],
  urgent = false,
  code,
  likesCount = 0,
  commentsCount = 0,
  liked = false,
  bookmarked = false,
  showActionsMenu = false,
  canEdit = true,
  canDelete = false,
  showPrivateMessage = true,
  labels = postCardLabelsFr,
  className,
  repliesExpanded = false,
  repliesPanelId,
  onRepliesClick,
  onTitleClick,
  onHashtagClick,
  onSubjectClick,
}: PostCardProps) {
  const [isLiked, setIsLiked] = useState(liked);
  const [isBookmarked, setIsBookmarked] = useState(bookmarked);
  const [likes, setLikes] = useState(likesCount);

  useEffect(() => {
    setIsLiked(liked);
  }, [liked]);

  useEffect(() => {
    setIsBookmarked(bookmarked);
  }, [bookmarked]);

  useEffect(() => {
    setLikes(likesCount);
  }, [likesCount]);

  const initials =
    authorInitials ??
    authorName
      .split(" ")
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

  return (
    <div className={cn("p-6", className)}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <Avatar className="size-11">
              {authorAvatarUrl ? (
                <AvatarImage src={authorAvatarUrl} alt={authorName} />
              ) : null}
              <AvatarFallback>
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-foreground">{authorName}</span>
              <span className="feed-post-meta text-xs text-muted-foreground">
                {postedAt} · {educationLevel}
              </span>
            </div>
          </div>
          {showActionsMenu ? (
            <PostCardActionsMenu
              canEdit={canEdit}
              canDelete={canDelete}
              labels={labels}
            />
          ) : null}
        </div>

        <h3 className="mb-2 text-subheading text-foreground">
          {onTitleClick ? (
            <button
              type="button"
              className="text-left transition-colors hover:text-primary"
              onClick={onTitleClick}
            >
              {title}
            </button>
          ) : (
            title
          )}
        </h3>
        <p className="feed-post-readable mb-4 text-sm leading-relaxed text-muted-foreground">
          {body}
        </p>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          {onSubjectClick ? (
            <button type="button" onClick={onSubjectClick}>
              <SubjectTag subject={subject} />
            </button>
          ) : (
            <SubjectTag subject={subject} />
          )}
          {hashtags.map((tag) =>
            onHashtagClick ? (
              <button
                key={tag}
                type="button"
                className="cursor-pointer text-meta text-muted-foreground transition-colors duration-300 hover:text-primary"
                onClick={() => onHashtagClick(tag)}
              >
                #{tag}
              </button>
            ) : (
              <span
                key={tag}
                className="text-meta text-muted-foreground"
              >
                #{tag}
              </span>
            ),
          )}
          {urgent ? (
            <Badge variant="destructive">{labels.urgent}</Badge>
          ) : null}
        </div>

        {code ? (
          <PostCardCodeBlock
            language={code.language}
            snippet={code.snippet}
            copyLabel={labels.copy}
            className="mb-4"
          />
        ) : null}

        <div className="flex items-center justify-between pt-4">
          <div className="flex items-center gap-4 sm:gap-6">
            <button
              type="button"
              className={cn(
                "flex items-center gap-2 text-sm transition-colors",
                isLiked
                  ? "text-primary"
                  : "text-muted-foreground hover:text-primary",
              )}
              onClick={() => {
                setIsLiked((current) => {
                  const next = !current;
                  setLikes((count) => count + (next ? 1 : -1));
                  return next;
                });
              }}
            >
              <Heart className={cn("size-5", isLiked && "fill-current")} />
              <span>{likes}</span>
            </button>
            {onRepliesClick ? (
              <button
                type="button"
                className={cn(
                  "flex items-center gap-2 text-sm transition-colors",
                  repliesExpanded
                    ? "text-primary"
                    : "text-muted-foreground hover:text-primary",
                )}
                aria-expanded={repliesExpanded}
                aria-controls={repliesPanelId}
                onClick={onRepliesClick}
              >
                <MessageCircle className="size-5 shrink-0" />
                <span>{labels.replies(commentsCount)}</span>
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 transition-transform duration-200",
                    repliesExpanded && "rotate-180",
                  )}
                  aria-hidden
                />
              </button>
            ) : (
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <MessageCircle className="size-5" />
                <span>{labels.replies(commentsCount)}</span>
              </span>
            )}
            <button
              type="button"
              className={cn(
                "flex items-center gap-2 transition-colors",
                isBookmarked
                  ? "text-primary"
                  : "text-muted-foreground hover:text-primary",
              )}
              aria-label={labels.bookmarkAria}
              onClick={() => setIsBookmarked((current) => !current)}
            >
              <Bookmark className={cn("size-5", isBookmarked && "fill-current")} />
            </button>
          </div>
          {showPrivateMessage ? (
            <button
              type="button"
              className="flex items-center gap-1.5 text-sm font-medium text-primary transition-colors hover:text-foreground"
              onClick={() => legacyDemoToast(labels.privateMessage)}
            >
              <Lock className="size-3.5" />
              {labels.privateMessage}
            </button>
          ) : null}
        </div>
    </div>
  );
}

export function PostCard({
  className,
  ...bodyProps
}: PostCardProps) {
  return (
    <article
      className={cn(
        SURFACE_CARD_CLASS,
        "w-full max-w-2xl text-left",
        className,
      )}
    >
      <PostCardBody {...bodyProps} />
    </article>
  );
}
