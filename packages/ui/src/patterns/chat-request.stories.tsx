import type { Meta, StoryObj } from "@storybook/react";

import { ChatComposerSession, chatComposerLabelsFr } from "./chat-composer";
import { ChatRequestNote, ChatRequestPanel, chatRequestLabelsFr } from "./chat-request";
import { patternStoryParameters, withPatternStoryFrame } from "./pattern-story-frame";

const meta = {
  title: "Patterns/ChatRequest",
  parameters: patternStoryParameters,
  decorators: [withPatternStoryFrame("form")],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const noop = () => {};

/** What the recipient of a message request reads above the composer. */
export const Received: Story = {
  render: () => (
    <ChatRequestPanel
      title="Alice Martin souhaite vous écrire"
      context="A répondu à votre question « Requêtes N+1 dans Rails »"
      description="Alice Martin ne sait pas que vous avez lu ce message. Répondre accepte la demande."
      labels={chatRequestLabelsFr}
      onAccept={noop}
      onIgnore={noop}
      onReport={noop}
      onBlock={noop}
    />
  ),
};

/** Set aside: it can still be accepted. */
export const Ignored: Story = {
  render: () => (
    <ChatRequestPanel
      title="Alice Martin souhaite vous écrire"
      description="Vous avez ignoré cette demande. Alice Martin ne le sait pas."
      labels={chatRequestLabelsFr}
      onAccept={noop}
      onReport={noop}
      onBlock={noop}
    />
  ),
};

/** The sender's composer before a first message: text only, 500 characters. */
export const FirstMessage: Story = {
  render: () => (
    <ChatComposerSession
      labels={chatComposerLabelsFr}
      textOnly
      maxLength={500}
      onSendText={async () => {}}
      onSendMedia={async () => {}}
      header={
        <ChatRequestNote>
          Bob Durand recevra ce message comme une demande : un seul message, sans pièce jointe,
          jusqu’à sa réponse.
        </ChatRequestNote>
      }
    />
  ),
};

/** The sender's side while they wait. */
export const Waiting: Story = {
  render: () => (
    <ChatRequestNote>
      En attente d’une réponse de Bob Durand. Vous pourrez écrire à nouveau ensuite.
    </ChatRequestNote>
  ),
};
