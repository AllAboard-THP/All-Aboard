import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import {
  ChatBlockedNotice,
  ChatConversationMenu,
  ChatDeleteDialog,
  ChatMessageMenu,
  ChatReportDialog,
  chatSafetyLabelsFr,
} from "./chat-safety";

const labels = chatSafetyLabelsFr;

/** Radix menus open from the keyboard in jsdom (no pointer events). */
function openMenu(testId: string) {
  fireEvent.keyDown(screen.getByTestId(testId), { key: "Enter" });
}

describe("chat safety controls (#241)", () => {
  beforeAll(() => {
    // Radix Checkbox measures itself.
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });

  it("offers Delete on your own message and Report on the other person’s", () => {
    const onDelete = vi.fn();
    const { unmount } = render(
      <ChatMessageMenu mine labels={labels} onDelete={onDelete} onReport={vi.fn()} />,
    );
    openMenu("chat-message-menu");
    expect(screen.queryByTestId("chat-message-report")).toBeNull();
    fireEvent.click(screen.getByTestId("chat-message-delete"));
    expect(onDelete).toHaveBeenCalledOnce();
    unmount();

    const onReport = vi.fn();
    render(<ChatMessageMenu mine={false} labels={labels} onReport={onReport} />);
    openMenu("chat-message-menu");
    expect(screen.queryByTestId("chat-message-delete")).toBeNull();
    fireEvent.click(screen.getByTestId("chat-message-report"));
    expect(onReport).toHaveBeenCalledOnce();
  });

  it("switches the conversation menu between Block and Unblock", () => {
    const onBlock = vi.fn();
    const { rerender } = render(
      <ChatConversationMenu
        labels={labels}
        blockedByMe={false}
        onReport={vi.fn()}
        onBlock={onBlock}
        onUnblock={vi.fn()}
      />,
    );
    openMenu("chat-conversation-menu");
    expect(screen.getByTestId("chat-report-person")).toBeTruthy();
    fireEvent.click(screen.getByTestId("chat-block"));
    expect(onBlock).toHaveBeenCalledOnce();

    const onUnblock = vi.fn();
    rerender(
      <ChatConversationMenu
        labels={labels}
        blockedByMe
        onReport={vi.fn()}
        onBlock={vi.fn()}
        onUnblock={onUnblock}
      />,
    );
    openMenu("chat-conversation-menu");
    expect(screen.queryByTestId("chat-block")).toBeNull();
    fireEvent.click(screen.getByTestId("chat-unblock"));
    expect(onUnblock).toHaveBeenCalledOnce();
  });

  it("leaves Report out of the menu when there is nothing to report", () => {
    render(
      <ChatConversationMenu
        prominent
        labels={labels}
        blockedByMe={false}
        onBlock={vi.fn()}
        onUnblock={vi.fn()}
      />,
    );
    openMenu("chat-conversation-menu");
    expect(screen.getByTestId("chat-block")).toBeTruthy();
    expect(screen.queryByTestId("chat-report-person")).toBeNull();
  });

  it("needs a reason before sending a report, and sends trimmed details and the block choice", () => {
    const onSubmit = vi.fn();
    render(
      <ChatReportDialog
        open
        onOpenChange={vi.fn()}
        target="message"
        onSubmit={onSubmit}
        labels={labels}
      />,
    );
    expect(screen.getByText("Signaler ce message")).toBeTruthy();
    const submit = screen.getByTestId("chat-report-submit") as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("chat-report-reason-harassment"));
    fireEvent.change(screen.getByTestId("chat-report-details"), {
      target: { value: "  Insultes répétées  " },
    });
    fireEvent.click(screen.getByTestId("chat-report-block"));
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);

    expect(onSubmit).toHaveBeenCalledWith({
      reason: "harassment",
      details: "Insultes répétées",
      block: true,
    });
  });

  it("hides the block box when the person is already blocked and shows errors", () => {
    render(
      <ChatReportDialog
        open
        onOpenChange={vi.fn()}
        target="person"
        onSubmit={vi.fn()}
        labels={labels}
        alreadyBlocked
        error="Vous avez déjà signalé ce message."
      />,
    );
    expect(screen.getByText("Signaler cette personne")).toBeTruthy();
    expect(screen.queryByTestId("chat-report-block")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("déjà signalé");
  });

  it("confirms a deletion", () => {
    const onConfirm = vi.fn();
    render(
      <ChatDeleteDialog open onOpenChange={vi.fn()} onConfirm={onConfirm} labels={labels} />,
    );
    fireEvent.click(screen.getByTestId("chat-delete-confirm"));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("tells who blocked, and lets only the blocker unblock", () => {
    const onUnblock = vi.fn();
    const { rerender } = render(
      <ChatBlockedNotice blockedByMe labels={labels} onUnblock={onUnblock} />,
    );
    expect(screen.getByTestId("chat-blocked-notice").textContent).toContain(
      "Vous avez bloqué",
    );
    fireEvent.click(screen.getByTestId("chat-blocked-unblock"));
    expect(onUnblock).toHaveBeenCalledOnce();

    rerender(<ChatBlockedNotice blockedByMe={false} labels={labels} onUnblock={onUnblock} />);
    expect(screen.getByTestId("chat-blocked-notice").textContent).toBe(
      "Vous ne pouvez pas répondre à cette conversation.",
    );
    expect(screen.queryByTestId("chat-blocked-unblock")).toBeNull();
  });

  it("adds reactions, Reply and Edit (own text only) to the message menu (#241 lot 2)", () => {
    const onReact = vi.fn();
    const onReply = vi.fn();
    const onEdit = vi.fn();
    const extras = {
      reactLabel: "Réagir",
      replyLabel: "Répondre",
      editLabel: "Modifier",
      reactions: ["👍", "❤️"],
      myReactions: ["❤️"],
      onReact,
      onReply,
      onEdit,
    };
    const { unmount } = render(
      <ChatMessageMenu mine labels={labels} onDelete={vi.fn()} extras={extras} />,
    );
    openMenu("chat-message-menu");
    const [thumb, heart] = screen.getAllByTestId("chat-message-react");
    expect(heart!.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(thumb!);
    expect(onReact).toHaveBeenCalledWith("👍", true);
    openMenu("chat-message-menu");
    fireEvent.click(screen.getByTestId("chat-message-edit"));
    expect(onEdit).toHaveBeenCalledOnce();
    unmount();

    render(<ChatMessageMenu mine={false} labels={labels} onReport={vi.fn()} extras={extras} />);
    openMenu("chat-message-menu");
    expect(screen.queryByTestId("chat-message-edit")).toBeNull();
    fireEvent.click(screen.getByTestId("chat-message-reply"));
    expect(onReply).toHaveBeenCalledOnce();
  });
});
