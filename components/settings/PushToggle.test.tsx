import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { actions } = vi.hoisted(() => ({
  actions: {
    saveSubscription: vi.fn(),
    deleteSubscription: vi.fn(),
    sendTestNotification: vi.fn(),
  },
}));
vi.mock("@/lib/notification/actions", () => actions);

import { PushToggle } from "./PushToggle";

const json = { endpoint: "https://push.example/1", keys: { p256dh: "p", auth: "a" } };
const subscription = { ...json, toJSON: () => json, unsubscribe: vi.fn(async () => true) };

/** 通知に対応したブラウザを再現する。 */
function mockBrowser({ permission = "default", subscribed = false, answer = "granted" } = {}) {
  const pushManager = {
    getSubscription: vi.fn(async () => (subscribed ? subscription : null)),
    subscribe: vi.fn(async () => subscription),
  };
  const registration = { pushManager };
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", { permission, requestPermission: vi.fn(async () => answer) });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      ready: Promise.resolve(registration),
      register: vi.fn(async () => registration),
      getRegistration: vi.fn(async () => registration),
    },
  });
  return pushManager;
}
const toggle = () => screen.getByRole("switch", { name: "この端末で通知を受け取る" });

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(actions).forEach((a) => a.mockResolvedValue({ ok: true }));
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

describe("PushToggle", () => {
  it("オンにすると許可を求め、この端末を登録する", async () => {
    const pushManager = mockBrowser();
    render(<PushToggle publicKey="pub" />);
    await waitFor(() => expect(toggle()).toBeEnabled());

    await userEvent.click(toggle());

    expect(await screen.findByText("この端末で通知を受け取ります")).toBeInTheDocument();
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: "pub",
    });
    expect(actions.saveSubscription).toHaveBeenCalledWith(json);
    expect(toggle()).toBeChecked();
  });

  it("許可されなければ登録せず、許可の方法を案内する", async () => {
    const pushManager = mockBrowser({ answer: "denied" });
    render(<PushToggle publicKey="pub" />);
    await waitFor(() => expect(toggle()).toBeEnabled());

    await userEvent.click(toggle());

    expect(await screen.findByText(/通知が拒否されています/)).toBeInTheDocument();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("登録済みならオンで表示し、オフにすると登録を解除する", async () => {
    mockBrowser({ permission: "granted", subscribed: true });
    render(<PushToggle publicKey="pub" />);
    await waitFor(() => expect(toggle()).toBeChecked());

    await userEvent.click(toggle());

    await waitFor(() => expect(toggle()).not.toBeChecked());
    expect(actions.deleteSubscription).toHaveBeenCalledWith(json.endpoint);
    expect(subscription.unsubscribe).toHaveBeenCalled();
  });

  it("テスト通知の失敗を表示する", async () => {
    mockBrowser({ permission: "granted", subscribed: true });
    actions.sendTestNotification.mockResolvedValue({ ok: false, error: "通知を送れませんでした" });
    render(<PushToggle publicKey="pub" />);

    await userEvent.click(await screen.findByRole("button", { name: "テスト通知を送る" }));

    expect(await screen.findByText("通知を送れませんでした")).toBeInTheDocument();
  });

  it("iPhone の Safari では、ホーム画面への追加を案内する", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)");
    render(<PushToggle publicKey="pub" />);

    expect(await screen.findByText(/ホーム画面に追加/)).toBeInTheDocument();
    expect(toggle()).toBeDisabled();
  });

  it("サーバーの鍵が未設定なら操作できない", async () => {
    mockBrowser();
    render(<PushToggle publicKey={null} />);

    expect(screen.getByText("サーバー側の通知設定がまだ完了していません。")).toBeInTheDocument();
    expect(toggle()).toBeDisabled();
  });
});
