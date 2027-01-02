import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";

import { TextBubble } from "./chat-message-bubbles";
import {
  ChatMessageEditor,
  ChatReactionBar,
  ChatReplyBanner,
  ChatReplyQuote,
  ChatTypingIndicator,
  chatMessageExtrasLabelsFr,
  type ChatReactionView,
} from "./chat-message-extras";
import {
  patternStoryParameters,
  withPatternStoryFrame,
} from "./pattern-story-frame";

const labels = chatMessageExtrasLabelsFr;

const meta = {
  title: "Patterns/ChatMessageExtras",
  parameters: patternStoryParameters,
  decorators: [withPatternStoryFrame("form")],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** A reply with its quote, reactions, the edit mark and "Seen". */
export const Thread: Story = {
  render: () => {
    const [reactions, setReactions] = useState<ChatReactionView[]>([
      { emoji: "👍", count: 2, mine: true },
      { emoji: "😂", count: 1, mine: false },
    ]);
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-start gap-1">
          <TextBubble body="Tu peux relire ma PR avant ce soir ?" />
          <span className="px-1 text-[10px] text-muted-foreground">14:02</span>
        </div>
        <div className="flex flex-col items-end gap-1">
          <ChatReplyQuote
            mine
            reply={{ authorName: "Alice Martin", kind: "text", excerpt: "Tu peux relire ma PR avant ce soir ?", deleted: false }}
            labels={labels}
            onJump={() => {}}
          />
          <TextBubble mine body="Oui, je regarde à 18h." />
          <ChatReactionBar
            mine
            reactions={reactions}
            labels={labels}
            onToggle={(emoji, on) =>
              setReactions((prev) =>
                prev.map((r) =>
                  r.emoji === emoji ? { ...r, mine: on, count: r.count + (on ? 1 : -1) } : r,
                ),
              )
            }
          />
          <span className="px-1 text-[10px] text-muted-foreground">14:05 · modifié · Vu</span>
        </div>
        <ChatTypingIndicator name="Alice Martin" labels={labels} />
      </div>
    );
  },
};

export const ReplyBanner: Story = {
  render: () => (
    <ChatReplyBanner
      reply={{ authorName: "Alice Martin", kind: "video", deleted: false }}
      labels={labels}
      onCancel={() => {}}
    />
  ),
};

export const InlineEditor: Story = {
  render: () => (
    <ChatMessageEditor
      initialBody="Rendez-vous à 14h"
      labels={labels}
      onSave={() => {}}
      onCancel={() => {}}
    />
  ),
};

export const DeletedQuote: Story = {
  render: () => (
    <ChatReplyQuote
      reply={{ authorName: "Alice Martin", kind: "text", deleted: true }}
      labels={labels}
    />
  ),
};
