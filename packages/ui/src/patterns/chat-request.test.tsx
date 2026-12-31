import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChatComposerSession, chatComposerLabelsFr } from "./chat-composer";
import { ChatRequestNote, ChatRequestPanel, chatRequestLabelsFr } from "./chat-request";

afterEach(cleanup);

describe("ChatRequestPanel", () => {
  const props = {
    title: "Alice souhaite vous écrire",
    description: "Alice ne sait pas que vous avez lu ce message.",
    labels: chatRequestLabelsFr,
  };

  it("names the request and offers the four answers", () => {
    const [onAccept, onIgnore, onReport, onBlock] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    render(
      <ChatRequestPanel
        {...props}
        context="A répondu à votre question"
        onAccept={onAccept}
        onIgnore={onIgnore}
        onReport={onReport}
        onBlock={onBlock}
      />,
    );
    expect(screen.getByRole("region", { name: props.title }).textContent).toContain(
      "A répondu à votre question",
    );
    for (const [name, handler] of [
      ["Accepter", onAccept],
      ["Ignorer", onIgnore],
      ["Signaler", onReport],
      ["Bloquer", onBlock],
    ] as const) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(handler).toHaveBeenCalledTimes(1);
    }
  });

  it("does not offer to ignore twice, and waits while an answer is sent", () => {
    render(<ChatRequestPanel {...props} onAccept={() => {}} pending />);
    expect(screen.queryByRole("button", { name: "Ignorer" })).toBeNull();
    expect(screen.queryByTestId("chat-request-context")).toBeNull();
    expect(screen.getByRole("button", { name: "Accepter" }).hasAttribute("disabled")).toBe(true);
  });
});

describe("the composer of a first message", () => {
  it("only takes text, up to the limit, and counts it", () => {
    render(
      <ChatComposerSession
        labels={chatComposerLabelsFr}
        textOnly
        maxLength={500}
        onSendText={async () => {}}
        onSendMedia={async () => {}}
        header={<ChatRequestNote>Une demande</ChatRequestNote>}
      />,
    );
    expect(screen.getByRole("status").textContent).toBe("Une demande");
    expect(screen.queryByRole("button", { name: "Micro" })).toBeNull();
    expect(screen.queryByTestId("chat-attach")).toBeNull();
    const input = screen.getByTestId("chat-message-input");
    expect(input.getAttribute("maxlength")).toBe("500");
    fireEvent.change(input, { target: { value: "Bonjour" } });
    expect(screen.getByTestId("chat-composer-count").textContent).toBe("7 / 500");
  });
});
