"use client";

import { Mail } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "../components/avatar";
import { Badge } from "../components/badge";
import { Button } from "../components/button";
import { Stat, StatStrip } from "../components/stat-strip";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../components/tabs";
import {
  legacyLabelsFr,
  type LegacyLabels,
} from "../i18n/legacy-labels";
import { cn } from "@allaboard/ui/lib/utils";
import { SURFACE_CARD_CLASS } from "./landing-layout";
import {
  legacyProfile,
  type LegacyProfile,
} from "./fixtures/legacy-profile";
import { legacyDemoToast } from "./legacy-story-feedback";

export function ProfileHeaderCard({
  profile = legacyProfile,
  labels = legacyLabelsFr,
  showMessageCta = true,
  avatarUrl,
  roleBadgeLabel,
  memberSinceLabel,
  editButtonLabel,
  onEditClick,
  onMessageClick,
  className,
}: {
  profile?: LegacyProfile;
  labels?: LegacyLabels;
  showMessageCta?: boolean;
  avatarUrl?: string;
  roleBadgeLabel?: string;
  memberSinceLabel?: string;
  editButtonLabel?: string;
  onEditClick?: () => void;
  onMessageClick?: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "chapter-rule flex flex-col items-start justify-between gap-6 pt-7 md:flex-row md:items-center",
        className,
      )}
    >
      <div className="flex items-center gap-4">
        <Avatar className="size-20">
          {avatarUrl ? (
            <AvatarImage src={avatarUrl} alt={profile.name} />
          ) : null}
          <AvatarFallback className="text-xl">{profile.initials}</AvatarFallback>
        </Avatar>
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h1 className="text-title">{profile.name}</h1>
            {roleBadgeLabel ? (
              <Badge variant="secondary">{roleBadgeLabel}</Badge>
            ) : null}
          </div>
          {profile.headline ? (
            <p className="mb-1 text-sm text-muted-foreground">{profile.headline}</p>
          ) : null}
          {profile.educationLevel ? (
            <p className="text-xs text-muted-foreground">
              {labels.profile.levelPrefix} {profile.educationLevel}
            </p>
          ) : null}
          {memberSinceLabel ? (
            <p className="mt-1 text-xs text-muted-foreground">{memberSinceLabel}</p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onEditClick && editButtonLabel ? (
          <Button type="button" variant="outline" onClick={onEditClick}>
            {editButtonLabel}
          </Button>
        ) : null}
        {showMessageCta ? (
          <Button
            
            onClick={
              onMessageClick ??
              (() => legacyDemoToast(labels.profile.sendMessage))
            }
          >
            <Mail data-icon="inline-start" />
            {labels.profile.sendMessage}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function ProfileStatGrid({
  profile = legacyProfile,
  labels = legacyLabelsFr,
  className,
}: {
  profile?: LegacyProfile;
  labels?: LegacyLabels;
  className?: string;
}) {
  return (
    <StatStrip className={className}>
      <Stat value={profile.postsCount} label={labels.profile.statsPosts} />
      <Stat value={profile.repliesCount} label={labels.profile.statsReplies} />
      <Stat value={profile.rating} label={labels.profile.statsRating} />
    </StatStrip>
  );
}

export function ProfileAboutCard({
  profile = legacyProfile,
  labels = legacyLabelsFr,
  className,
}: {
  profile?: LegacyProfile;
  labels?: LegacyLabels;
  className?: string;
}) {
  return (
    <div className={cn(SURFACE_CARD_CLASS, "p-6", className)}>
      <h2 className="mb-3 text-heading">{labels.profile.aboutTitle}</h2>
      <p className="leading-relaxed text-muted-foreground">{profile.bio}</p>
    </div>
  );
}

export function ProfileActivityTabs({
  profile = legacyProfile,
  labels = legacyLabelsFr,
  className,
}: {
  profile?: LegacyProfile;
  labels?: LegacyLabels;
  className?: string;
}) {
  return (
    <div className={cn(SURFACE_CARD_CLASS, "p-6", className)}>
      <Tabs defaultValue="posts">
        <TabsList className="mb-5">
          <TabsTrigger
            value="posts"
          >
            {labels.profile.tabPosts}
          </TabsTrigger>
          <TabsTrigger
            value="replies"
          >
            {labels.profile.tabReplies}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="posts" className="space-y-4">
          {profile.posts.length > 0 ? (
            profile.posts.map((post) => (
              <div
                key={post.id}
                className="rounded-lg border border-border p-4"
              >
                <h3 className="font-semibold text-primary">{post.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  {post.excerpt}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {post.timeAgo}
                </p>
              </div>
            ))
          ) : (
            <p className="py-10 text-center text-muted-foreground">
              {labels.profile.postsEmpty}
            </p>
          )}
        </TabsContent>

        <TabsContent value="replies" className="space-y-4">
          {profile.replies.length > 0 ? (
            profile.replies.map((reply) => (
              <div
                key={reply.id}
                className="rounded-lg border border-border p-4"
              >
                <p className="mb-2 text-sm text-muted-foreground">
                  <strong>{labels.profile.replyOnPrefix}</strong> {reply.postTitle}
                </p>
                <p className="text-muted-foreground">{reply.body}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {labels.profile.publishedPrefix} {reply.timeAgo}
                </p>
              </div>
            ))
          ) : (
            <p className="py-10 text-center text-muted-foreground">
              {labels.profile.repliesEmpty}
            </p>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
