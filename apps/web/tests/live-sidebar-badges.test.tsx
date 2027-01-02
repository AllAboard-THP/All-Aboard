import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { subscribeInboxChannel } from "@/lib/inbox-channel";
import { useLiveSidebarBadges } from "@/lib/use-live-sidebar-badges";

type FakeSocket = {
  url: string;
  closed: boolean;
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
};

const INITIAL = { messageCount: 1, feedCount: 0, dashboardCount: 1, projectCount: 0 };
const CHANGED = { data: '{"type":"inbox.changed","conversationId":"c"}' };

function Badge({ enabled = true }: { enabled?: boolean }) {
  return <output>{useLiveSidebarBadges(INITIAL, enabled).messageCount}</output>;
}

describe("live navbar badges", () => {
  let sockets: FakeSocket[];
  let unread: number;
  let badgesStatus: number;
  let tokenStatus: number;

  beforeEach(() => {
    sockets = [];
    unread = 4;
    badgesStatus = 200;
    tokenStatus = 200;
    vi.stubGlobal(
      "WebSocket",
      class {
        closed = false;
        constructor(public url: string) {
          sockets.push(this);
        }
        close() {
          this.closed = true;
        }
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/me/ws-token"
          ? Response.json({ token: "t", expiresIn: 60 }, { status: tokenStatus })
          : Response.json(
              { unreadMessages: unread, answeredHelpRequests: 0, projectInvitations: 0, projectApplications: 0, projectAnswers: 0 },
              { status: badgesStatus },
            ),
      ),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("follows the inbox channel and clears when messages are read", async () => {
    render(<Badge />);
    expect(screen.getByRole("status").textContent).toBe("1");
    await waitFor(() => expect(sockets).toHaveLength(1));

    act(() => sockets[0]!.onmessage?.(CHANGED));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("4"));
    unread = 0;
    act(() => sockets[0]!.onmessage?.(CHANGED));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("0"));
  });

  it("catches up once the socket is open, and for each listener that joins later", async () => {
    render(<Badge />);
    await waitFor(() => expect(sockets).toHaveLength(1));
    expect(fetch).not.toHaveBeenCalledWith("/api/me/badges", expect.anything());
    act(() => sockets[0]!.onopen?.());
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("4"));

    const badgeRequests = () =>
      vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/me/badges").length;
    expect(badgeRequests()).toBe(1);
    const late = vi.fn();
    const unsubscribe = subscribeInboxChannel(late);
    await waitFor(() => expect(late).toHaveBeenCalledTimes(1));
    expect(badgeRequests()).toBe(1);
    expect(sockets).toHaveLength(1);
    unsubscribe();
  });

  it("keeps the last count when the request fails", async () => {
    badgesStatus = 503;
    render(<Badge />);
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0]!.onmessage?.(CHANGED));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/me/badges", expect.anything()));
    expect(screen.getByRole("status").textContent).toBe("1");
  });

  it("shares one socket and closes it with the last listener", async () => {
    render(<Badge />);
    const other = vi.fn();
    const unsubscribe = subscribeInboxChannel(other);
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0]!.onmessage?.(CHANGED));
    await waitFor(() => expect(other).toHaveBeenCalledTimes(1));
    cleanup();
    expect(sockets[0]!.closed).toBe(false);
    unsubscribe();
    expect(sockets[0]!.closed).toBe(true);
    expect(sockets).toHaveLength(1);
  });

  it("opens nothing when signed out", async () => {
    render(<Badge enabled={false} />);
    expect(fetch).not.toHaveBeenCalled();
    cleanup();

    // Session expired: no retry, and a later subscriber can start again.
    tokenStatus = 401;
    const first = subscribeInboxChannel(vi.fn());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    tokenStatus = 200;
    const second = subscribeInboxChannel(vi.fn());
    await waitFor(() => expect(sockets).toHaveLength(1));
    first();
    second();
  });
});
