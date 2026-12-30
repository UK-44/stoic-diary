// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, revalidatePath, sendToUser } = vi.hoisted(() => ({
  prisma: {
    notification: { create: vi.fn(), count: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    pushSubscription: { upsert: vi.fn(), deleteMany: vi.fn() },
  },
  revalidatePath: vi.fn(),
  sendToUser: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma }));
vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
  requireUserId: vi.fn(async () => "user-1"),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./push", () => ({ sendToUser }));

import {
  createNotification,
  deleteNotification,
  deleteSubscription,
  saveSubscription,
  sendTestNotification,
  updateNotification,
} from "./actions";

const input = { message: " 日記を書こう ", time: "22:00", enabled: true };
const data = {
  message: "日記を書こう",
  time: "22:00",
  enabled: true,
  nextSendAt: new Date("2026-12-26T13:00:00Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-26T03:00:00Z")); // JST 12:00
  prisma.notification.count.mockResolvedValue(0);
  prisma.notification.updateMany.mockResolvedValue({ count: 1 });
  prisma.notification.deleteMany.mockResolvedValue({ count: 1 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("通知の追加・編集・削除", () => {
  it("次に送る日時を計算して追加する", async () => {
    expect(await createNotification(input)).toEqual({ ok: true });

    expect(prisma.notification.create).toHaveBeenCalledWith({ data: { userId: "user-1", ...data } });
    expect(revalidatePath).toHaveBeenCalled();
  });

  it.each([
    [{ message: "  " }, "文言を入力してください"],
    [{ message: "あ".repeat(201) }, "文言は 200 文字以内で入力してください"],
    [{ time: "25:00" }, "時刻を指定してください"],
  ])("不正な入力 %# は保存しない", async (overrides, error) => {
    expect(await createNotification({ ...input, ...overrides })).toEqual({ ok: false, error });
    expect(await updateNotification("n1", { ...input, ...overrides })).toEqual({ ok: false, error });

    expect(prisma.notification.create).not.toHaveBeenCalled();
    expect(prisma.notification.updateMany).not.toHaveBeenCalled();
  });

  it("20 件を超えて追加できない", async () => {
    prisma.notification.count.mockResolvedValue(20);

    expect((await createNotification(input)).ok).toBe(false);
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it("自分の通知だけを編集・削除できる", async () => {
    await updateNotification("n1", input);
    await deleteNotification("n1");

    const where = { id: "n1", userId: "user-1" };
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({ where, data });
    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({ where: { ...where, kind: "MESSAGE" } });
  });

  it("対象が無ければエラーを返す", async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 0 });
    prisma.notification.deleteMany.mockResolvedValue({ count: 0 });

    expect((await updateNotification("x", input)).ok).toBe(false);
    expect((await deleteNotification("x")).ok).toBe(false);
  });
});

describe("端末の登録", () => {
  const subscription = { endpoint: "https://push.example/1", keys: { p256dh: "p", auth: "a" } };

  it("同じ端末は上書きで登録する", async () => {
    expect(await saveSubscription(subscription)).toEqual({ ok: true });

    const saved = { userId: "user-1", p256dh: "p", auth: "a" };
    expect(prisma.pushSubscription.upsert).toHaveBeenCalledWith({
      where: { endpoint: subscription.endpoint },
      update: saved,
      create: { endpoint: subscription.endpoint, ...saved },
    });
  });

  it("https 以外の送り先は登録しない", async () => {
    expect((await saveSubscription({ ...subscription, endpoint: "http://localhost" })).ok).toBe(false);
    expect(prisma.pushSubscription.upsert).not.toHaveBeenCalled();
  });

  it("自分の端末だけを解除できる", async () => {
    await deleteSubscription(subscription.endpoint);

    expect(prisma.pushSubscription.deleteMany).toHaveBeenCalledWith({
      where: { endpoint: subscription.endpoint, userId: "user-1" },
    });
  });

  it("テスト通知は 1 台にも送れなければエラーを返す", async () => {
    sendToUser.mockResolvedValueOnce(1);
    expect(await sendTestNotification()).toEqual({ ok: true });

    sendToUser.mockResolvedValueOnce(0);
    expect((await sendTestNotification()).ok).toBe(false);

    vi.spyOn(console, "error").mockImplementation(() => {});
    sendToUser.mockRejectedValueOnce(new Error("鍵なし"));
    expect((await sendTestNotification()).ok).toBe(false);
  });
});
