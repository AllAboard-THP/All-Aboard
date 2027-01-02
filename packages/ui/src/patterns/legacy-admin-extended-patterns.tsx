"use client";

import { useState } from "react";
import { Check, Crown, Trash2, User } from "lucide-react";

import { Avatar, AvatarFallback } from "../components/avatar";
import { Badge } from "../components/badge";
import { Button } from "../components/button";
import { DataTable } from "../components/data-table";
import { Page, PageHeader } from "../components/page-header";
import { Panel, PanelNote } from "../components/panel";
import {
  legacyLabelsFr,
  type LegacyLabels,
} from "../i18n/legacy-labels";
import { cn } from "@allaboard/ui/lib/utils";
import {
  legacyAdminUsers,
  type AdminUserRow,
} from "./fixtures/legacy-admin-users";
import {
  legacyModeration,
  type ModerationFixture,
  type ModerationFlaggedComment,
  type ModerationFlaggedPost,
} from "./fixtures/legacy-moderation";
import { legacyDemoToast } from "./legacy-story-feedback";

function ModerationItemActions({
  labels,
  onApprove,
  onReject,
}: {
  labels: LegacyLabels;
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <div className="flex gap-3">
      <Button
        type="button"
        size="sm"
        variant="default"
        onClick={() => {
          onApprove();
          legacyDemoToast(labels.moderation.approve);
        }}
      >
        <Check data-icon="inline-start" />
        {labels.moderation.approve}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="destructive"
        onClick={() => {
          onReject();
          legacyDemoToast(labels.moderation.reject);
        }}
      >
        <Trash2 data-icon="inline-start" />
        {labels.moderation.reject}
      </Button>
    </div>
  );
}

function FlaggedPostRow({
  post,
  labels,
  onApprove,
  onReject,
}: {
  post: ModerationFlaggedPost;
  labels: LegacyLabels;
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <li className="px-(--gutter) py-5">
      <div className="mb-3 flex items-start gap-3">
        <Avatar className="size-8 shrink-0">
          <AvatarFallback className="text-xs">{post.authorInitials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{post.authorName}</span>
            <span className="text-xs text-muted-foreground">{post.timeAgo}</span>
            <Badge variant="info">{labels.moderation.pendingBadge}</Badge>
          </div>
          <p className="mb-1 font-semibold">{post.title}</p>
          <p className="line-clamp-3 text-sm text-muted-foreground">{post.body}</p>
        </div>
      </div>
      <ModerationItemActions
        labels={labels}
        onApprove={onApprove}
        onReject={onReject}
      />
    </li>
  );
}

function FlaggedCommentRow({
  comment,
  labels,
  onApprove,
  onReject,
}: {
  comment: ModerationFlaggedComment;
  labels: LegacyLabels;
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <li className="px-(--gutter) py-5">
      <div className="mb-3 flex items-start gap-3">
        <Avatar className="size-8 shrink-0">
          <AvatarFallback className="text-xs">
            {comment.authorInitials}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{comment.authorName}</span>
            <span className="text-xs text-muted-foreground">{comment.timeAgo}</span>
            <Badge variant="info">{labels.moderation.pendingBadge}</Badge>
          </div>
          <p className="mb-1 text-xs text-muted-foreground">
            {labels.moderation.replyToPrefix}{" "}
            <span>{comment.postTitle}</span>
          </p>
          <p className="text-sm text-muted-foreground">{comment.body}</p>
        </div>
      </div>
      <ModerationItemActions
        labels={labels}
        onApprove={onApprove}
        onReject={onReject}
      />
    </li>
  );
}

export function AdminModerationQueue({
  fixture = legacyModeration,
  labels = legacyLabelsFr,
  className,
}: {
  fixture?: ModerationFixture;
  labels?: LegacyLabels;
  className?: string;
}) {
  const [flaggedPosts, setFlaggedPosts] = useState(fixture.flaggedPosts);
  const [flaggedComments, setFlaggedComments] = useState(
    fixture.flaggedComments,
  );
  const total = flaggedPosts.length + flaggedComments.length;

  return (
    <Page className={className}>
      <PageHeader
        back={
          <button
            type="button"
            className="link cursor-pointer"
            onClick={() => legacyDemoToast(labels.adminUsers.back)}
          >
            {labels.adminUsers.back}
          </button>
        }
        title={labels.moderation.title}
        description={labels.moderation.subtitle(total)}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => legacyDemoToast(labels.moderation.denylist)}
          >
            {labels.moderation.denylist}
          </Button>
        }
      />

      <Panel title={labels.moderation.postsTitle} status={flaggedPosts.length || undefined}>
        {flaggedPosts.length > 0 ? (
          <ul className="rows m-0 list-none p-0">
            {flaggedPosts.map((post) => (
              <FlaggedPostRow
                key={post.id}
                post={post}
                labels={labels}
                onApprove={() =>
                  setFlaggedPosts((items) =>
                    items.filter((item) => item.id !== post.id),
                  )
                }
                onReject={() =>
                  setFlaggedPosts((items) =>
                    items.filter((item) => item.id !== post.id),
                  )
                }
              />
            ))}
          </ul>
        ) : (
          <PanelNote>{labels.moderation.postsEmpty}</PanelNote>
        )}
      </Panel>

      <Panel title={labels.moderation.commentsTitle} status={flaggedComments.length || undefined}>
        {flaggedComments.length > 0 ? (
          <ul className="rows m-0 list-none p-0">
            {flaggedComments.map((comment) => (
              <FlaggedCommentRow
                key={comment.id}
                comment={comment}
                labels={labels}
                onApprove={() =>
                  setFlaggedComments((items) =>
                    items.filter((item) => item.id !== comment.id),
                  )
                }
                onReject={() =>
                  setFlaggedComments((items) =>
                    items.filter((item) => item.id !== comment.id),
                  )
                }
              />
            ))}
          </ul>
        ) : (
          <PanelNote>{labels.moderation.commentsEmpty}</PanelNote>
        )}
      </Panel>
    </Page>
  );
}

export function AdminUsersTable({
  users: initialUsers = legacyAdminUsers,
  labels = legacyLabelsFr,
  className,
}: {
  users?: AdminUserRow[];
  labels?: LegacyLabels;
  className?: string;
}) {
  const [users, setUsers] = useState(initialUsers);
  const columns = labels.adminUsers.columns;

  const toggleAdmin = (userId: string) => {
    setUsers((items) =>
      items.map((user) =>
        user.id === userId
          ? {
              ...user,
              role: user.role === "admin" ? "student" : "admin",
            }
          : user,
      ),
    );
  };

  const toggleMentor = (userId: string) => {
    setUsers((items) =>
      items.map((user) =>
        user.id === userId ? { ...user, isMentor: !user.isMentor } : user,
      ),
    );
  };

  return (
    <Page className={className}>
      <PageHeader
        back={
          <button
            type="button"
            className="link cursor-pointer"
            onClick={() => legacyDemoToast(labels.adminUsers.back)}
          >
            {labels.adminUsers.back}
          </button>
        }
        title={labels.adminUsers.title}
        description={labels.adminUsers.total(users.length)}
        actions={
          <Button onClick={() => legacyDemoToast(labels.adminUsers.createAdmin)}>
            <Crown data-icon="inline-start" />
            {labels.adminUsers.createAdmin}
          </Button>
        }
      />

      <div className="surface-card py-2">
        <DataTable>
          <thead>
            <tr>
              <th>{columns.name}</th>
              <th>{columns.email}</th>
              <th>{columns.posts}</th>
              <th>{columns.comments}</th>
              <th>{columns.role}</th>
              <th>{columns.createdAt}</th>
              <th>{columns.actions}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>
                  <span className="inline-flex items-center gap-2">
                    <Avatar className="size-6">
                      <AvatarFallback className="text-[10px]">
                        {user.initials}
                      </AvatarFallback>
                    </Avatar>
                    {user.name}
                  </span>
                </td>
                <td>
                  {user.email || "—"}
                </td>
                <td>{user.postsCount}</td>
                <td>{user.commentsCount}</td>
                <td>
                  <span
                    className={cn(
                      user.role === "admin"
                        ? "text-ice"
                        : "text-muted-foreground",
                    )}
                  >
                    {user.role === "admin" ? (
                      <Crown className="mr-1 inline size-3" />
                    ) : (
                      <User className="mr-1 inline size-3" />
                    )}
                    {user.role === "admin"
                      ? labels.adminUsers.roleAdmin
                      : labels.adminUsers.roleStudent}
                  </span>
                  {user.isMentor ? (
                    <span className="ml-2 text-xs font-semibold text-primary">
                      {labels.adminUsers.mentorBadge}
                    </span>
                  ) : null}
                </td>
                <td>
                  {user.createdAt}
                </td>
                <td>
                  <div className="flex flex-col gap-1">
                    <button
                      type="button"
                      className={cn(
                        "text-left text-xs transition-colors",
                        user.role === "admin"
                          ? "text-destructive hover:text-destructive"
                          : "text-ice hover:text-ice",
                      )}
                      onClick={() => {
                        toggleAdmin(user.id);
                        legacyDemoToast(
                          user.role === "admin"
                            ? labels.adminUsers.demoteAdmin
                            : labels.adminUsers.promoteAdmin,
                        );
                      }}
                    >
                      {user.role === "admin"
                        ? labels.adminUsers.demoteAdmin
                        : labels.adminUsers.promoteAdmin}
                    </button>
                    <button
                      type="button"
                      className={cn(
                        "text-left text-xs transition-colors",
                        user.isMentor
                          ? "text-destructive hover:text-destructive"
                          : "text-primary hover:text-arrival-hover",
                      )}
                      onClick={() => {
                        toggleMentor(user.id);
                        legacyDemoToast(
                          user.isMentor
                            ? labels.adminUsers.removeMentor
                            : labels.adminUsers.promoteMentor,
                        );
                      }}
                    >
                      {user.isMentor
                        ? labels.adminUsers.removeMentor
                        : labels.adminUsers.promoteMentor}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </div>
    </Page>
  );
}
