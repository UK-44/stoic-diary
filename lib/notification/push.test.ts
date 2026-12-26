// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, sendNotification } = vi.hoisted(() => ({
  prisma: { pushSubscription: { findMany: vi.fn(), deleteMany: vi.fn() } },
  sendNotification: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma }));
vi.mock("web-push", () => ({ sendNotification }));

import { getVapidPublicKey, sendToUser } from "./push";

const sub = (id: string) => ({ id, endpoint: `https://push.example/${id}`, p256dh: "p", auth: "a" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  prisma.pushSubscription.findMany.mockResolvedValue([sub("s1"), sub("s2")]);
  sendNotification.mockResolvedValue({});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sendToUser", () => {
  it("ユーザーの全端末へ文言を送り、送れた数を返す", async () => {
    expect(await sendToUser("user-1", "日記を書こう")).toBe(2);

    expect(prisma.pushSubscription.findMany).toHaveBeenCalledWith({ where: { userId: "user-1" } });
    expect(sendNotification).toHaveBeenCalledWith(
      { endpoint: "https://push.example/s1", keys: { p256dh: "p", auth: "a" } },
      JSON.stringify({ body: "日記を書こう" }),
      expect.objectContaining({
        vapidDetails: expect.objectContaining({ publicKey: "pub", privateKey: "priv" }),
      }),
    );
  });

  it.each([404, 410])("無効になった送り先（%s）は削除し、他の端末には送る", async (statusCode) => {
    sendNotification.mockRejectedValueOnce({ statusCode });

    expect(await sendToUser("user-1", "x")).toBe(1);
    expect(prisma.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { id: "s1" } });
  });

  it("一時的な失敗では送り先を削除しない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendNotification.mockRejectedValueOnce({ statusCode: 500 });

    expect(await sendToUser("user-1", "x")).toBe(1);
    expect(prisma.pushSubscription.deleteMany).not.toHaveBeenCalled();
  });

  it("鍵が未設定ならエラーにする", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");

    expect(getVapidPublicKey()).toBeNull();
    await expect(sendToUser("user-1", "x")).rejects.toThrow("VAPID");
  });
});
