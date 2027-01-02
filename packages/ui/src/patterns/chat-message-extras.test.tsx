import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  ChatMessageEditor,
  ChatReactionBar,
  ChatReplyBanner,
  ChatReplyQuote,
  ChatTypingIndicator,
  chatMessageExtrasLabelsFr,
} from "./chat-message-extras";

const labels = chatMessageExtrasLabelsFr;

describe("chat message extras (#241 lot 2)", () => {
  it("toggles the viewer’s own reaction from a chip", () => {
    const onToggle = vi.fn();
    render(
      <ChatReactionBar
        reactions={[
          { emoji: "👍", count: 2, mine: true },
          { emoji: "❤️", count: 1, mine: false },
        ]}
        labels={labels}
        onToggle={onToggle}
      />,
    );
    const [thumb, heart] = screen.getAllByTestId("chat-reaction");
    expect(thumb!.getAttribute("aria-pressed")).toBe("true");
    expect(thumb!.getAttribute("aria-label")).toBe("👍 2");
    fireEvent.click(thumb!);
    fireEvent.click(heart!);
    expect(onToggle.mock.calls).toEqual([
      ["👍", false],
      ["❤️", true],
    ]);
  });

  it("renders nothing without reactions and does not toggle when disabled", () => {
    const { container, rerender } = render(<ChatReactionBar reactions={[]} labels={labels} />);
    expect(container.firstChild).toBeNull();
    const onToggle = vi.fn();
    rerender(
      <ChatReactionBar
        reactions={[{ emoji: "✅", count: 1, mine: false }]}
        labels={labels}
        onToggle={onToggle}
        disabled
      />,
    );
    fireEvent.click(screen.getByTestId("chat-reaction"));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("quotes text, media and deleted messages, and jumps on click", () => {
    const onJump = vi.fn();
    const { rerender } = render(
      <ChatReplyQuote
        reply={{ authorName: "Alice", kind: "text", excerpt: "Tu peux relire ?", deleted: false }}
        labels={labels}
        onJump={onJump}
      />,
    );
    expect(screen.getByTestId("chat-reply-quote").textContent).toBe("AliceTu peux relire ?");
    fireEvent.click(screen.getByTestId("chat-reply-quote"));
    expect(onJump).toHaveBeenCalledOnce();

    rerender(
      <ChatReplyQuote reply={{ authorName: "Alice", kind: "audio", deleted: false }} labels={labels} />,
    );
    expect(screen.getByTestId("chat-reply-quote").textContent).toContain("Message vocal");

    rerender(
      <ChatReplyQuote
        reply={{ authorName: "Alice", kind: "text", deleted: true }}
        labels={labels}
        onJump={onJump}
      />,
    );
    expect(screen.getByTestId("chat-reply-quote").textContent).toContain("Message supprimé");
    expect((screen.getByTestId("chat-reply-quote") as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows who is being replied to and cancels", () => {
    const onCancel = vi.fn();
    render(
      <ChatReplyBanner
        reply={{ authorName: "Bob", kind: "video", deleted: false }}
        labels={labels}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByTestId("chat-reply-banner").textContent).toContain("Réponse à Bob");
    expect(screen.getByTestId("chat-reply-banner").textContent).toContain("Message vidéo");
    fireEvent.click(screen.getByTestId("chat-reply-cancel"));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("saves an edit on Enter, not when unchanged, and cancels on Escape", () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();
    render(
      <ChatMessageEditor initialBody="Rendez-vous à 14h" labels={labels} onSave={onSave} onCancel={onCancel} />,
    );
    const input = screen.getByTestId("chat-message-editor-input") as HTMLTextAreaElement;
    const save = screen.getByTestId("chat-message-editor-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "  Rendez-vous à 15h " } });
    fireEvent.submit(input.form!);
    expect(onSave).toHaveBeenCalledWith("Rendez-vous à 15h");

    fireEvent.keyDown(input, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("says who is typing", () => {
    render(<ChatTypingIndicator name="Alice" labels={labels} />);
    expect(screen.getByRole("status").textContent).toBe("Alice écrit…");
  });
});
