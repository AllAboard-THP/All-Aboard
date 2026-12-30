import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PushToggle } from "@/components/features/push-toggle";
import { ReplyNotifications } from "@/components/features/reply-notifications";
import { renderWithI18n } from "./i18n-test-utils";

const push = vi.hoisted(() => ({
  detectPushSupport: vi.fn(),
  fetchPushConfig: vi.fn(),
  currentSubscription: vi.fn(),
  enablePush: vi.fn(),
  disablePush: vi.fn(),
}));
const toast = vi.hoisted(() => ({ info: vi.fn(), success: vi.fn(), error: vi.fn() }));

vi.mock("@/lib/push-client", () => push);
vi.mock("sonner", () => ({ toast }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
  push.detectPushSupport.mockReturnValue("supported");
  push.fetchPushConfig.mockResolvedValue({ enabled: true, publicKey: "key" });
  push.currentSubscription.mockResolvedValue(null);
  push.enablePush.mockResolvedValue("enabled");
  vi.stubGlobal("Notification", { permission: "default" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const shown = () => screen.findByTestId("reply-notifications");
/** Long enough for the checks of the browser to end. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("PushToggle", () => {
  it("tells the page around it whether notifications are on (mission alerts)", async () => {
    const states: string[] = [];
    const onStateChange = (state: string) => states.push(state);
    renderWithI18n(<PushToggle onStateChange={onStateChange} />);
    fireEvent.click(await screen.findByTestId("push-toggle"));
    await waitFor(() => expect(states).toEqual(["hidden", "off", "busy", "on"]));
    push.disablePush.mockResolvedValue(undefined);
    fireEvent.click(screen.getByTestId("push-toggle"));
    await waitFor(() => expect(states.slice(4)).toEqual(["busy", "off"]));
  });
});

describe("ReplyNotifications", () => {
  it("turns them on from the request, then says so", async () => {
    renderWithI18n(<ReplyNotifications wanted />);
    fireEvent.click(await screen.findByRole("button", { name: "Me prévenir des réponses" }));
    await screen.findByText("Les réponses vous seront notifiées sur ce navigateur.");
    expect(push.enablePush).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith("Notifications activées sur ce navigateur.");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("only says so when this browser has them already", async () => {
    push.currentSubscription.mockResolvedValue({});
    renderWithI18n(<ReplyNotifications wanted />);
    expect((await shown()).dataset.state).toBe("on");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("leads to the profile when its option is off, even with notifications on", async () => {
    push.currentSubscription.mockResolvedValue({});
    renderWithI18n(<ReplyNotifications wanted={false} />);
    expect((await shown()).dataset.state).toBe("option_off");
    expect(screen.getByRole("link", { name: "votre profil" }).getAttribute("href")).toBe("/profile");
  });

  it("explains why it cannot, on an iPhone or in a browser that refuses", async () => {
    push.detectPushSupport.mockReturnValue("needs_home_screen");
    renderWithI18n(<ReplyNotifications wanted />);
    fireEvent.click(await screen.findByRole("button"));
    expect(toast.info).toHaveBeenLastCalledWith(expect.stringContaining("écran d’accueil"));
    cleanup();

    push.detectPushSupport.mockReturnValue("supported");
    vi.stubGlobal("Notification", { permission: "denied" });
    renderWithI18n(<ReplyNotifications wanted />);
    fireEvent.click(await screen.findByRole("button"));
    expect(toast.info).toHaveBeenLastCalledWith(expect.stringContaining("bloquées"));
    expect(push.enablePush).not.toHaveBeenCalled();
  });

  it("comes back to off when the browser refuses or fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    push.enablePush.mockRejectedValueOnce(new Error("network"));
    renderWithI18n(<ReplyNotifications wanted />);
    fireEvent.click(await screen.findByRole("button"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect((await shown()).dataset.state).toBe("off");

    push.enablePush.mockResolvedValueOnce("denied");
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(screen.getByRole("button").dataset.state).toBe("denied"));
  });

  it("shows nothing without push in the browser or on the server", async () => {
    push.detectPushSupport.mockReturnValue("unsupported");
    renderWithI18n(<ReplyNotifications wanted />);
    await settled();
    expect(screen.queryByTestId("reply-notifications")).toBeNull();
    cleanup();

    push.detectPushSupport.mockReturnValue("supported");
    push.fetchPushConfig.mockResolvedValue({ enabled: false });
    renderWithI18n(<ReplyNotifications wanted={false} />);
    await settled();
    expect(screen.queryByTestId("reply-notifications")).toBeNull();
  });
});
