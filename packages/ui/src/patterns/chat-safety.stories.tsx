import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";

import { Button } from "../components/button";
import { DeletedBubble, TextBubble } from "./chat-message-bubbles";
import {
  ChatBlockedNotice,
  ChatConversationMenu,
  ChatDeleteDialog,
  ChatMessageMenu,
  ChatReportDialog,
  chatSafetyLabelsFr,
} from "./chat-safety";
import {
  patternStoryParameters,
  withPatternStoryFrame,
} from "./pattern-story-frame";

const labels = chatSafetyLabelsFr;

const meta = {
  title: "Patterns/ChatSafety",
  parameters: patternStoryParameters,
  decorators: [withPatternStoryFrame("form")],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** Message menus, the deleted placeholder and the conversation menu. */
export const Thread: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between border-b border-border pb-2">
        <span className="font-semibold">Alice Martin</span>
        <ChatConversationMenu
          labels={labels}
          blockedByMe={false}
          onReport={() => {}}
          onBlock={() => {}}
          onUnblock={() => {}}
        />
      </div>
      <div className="flex items-end gap-2">
        <TextBubble body="Tu peux m’envoyer ton écran ?" />
        <ChatMessageMenu mine={false} labels={labels} onReport={() => {}} />
      </div>
      <div className="flex flex-row-reverse items-end gap-2">
        <TextBubble mine body="Oui, deux minutes." />
        <ChatMessageMenu mine labels={labels} onDelete={() => {}} />
      </div>
      <div className="flex flex-row-reverse">
        <DeletedBubble mine label="Message supprimé" />
      </div>
    </div>
  ),
};

/** On a profile: beside the main action, with nothing to report yet. */
export const ProfileMenu: Story = {
  render: () => (
    <div className="flex items-center gap-2">
      <Button>Message à Alice Martin</Button>
      <ChatConversationMenu
        prominent
        labels={{ ...labels, conversationActions: "Autres actions" }}
        blockedByMe={false}
        onBlock={() => {}}
        onUnblock={() => {}}
      />
    </div>
  ),
};

export const ReportDialog: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Signaler</Button>
        <ChatReportDialog
          open={open}
          onOpenChange={setOpen}
          target="message"
          onSubmit={() => setOpen(false)}
          labels={labels}
        />
      </>
    );
  },
};

export const DeleteDialog: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Supprimer</Button>
        <ChatDeleteDialog
          open={open}
          onOpenChange={setOpen}
          onConfirm={() => setOpen(false)}
          labels={labels}
        />
      </>
    );
  },
};

export const BlockedNotices: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <ChatBlockedNotice blockedByMe labels={labels} onUnblock={() => {}} />
      <ChatBlockedNotice blockedByMe={false} labels={labels} />
    </div>
  ),
};
