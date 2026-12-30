// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, sendToUser, missedDayMessage } = vi.hoisted(() => ({
  prisma: { notification: { findMany: vi.fn(), updateMany: vi.fn() } },
  sendToUser: vi.fn(),
  missedDayMessage: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma }));
vi.mock("./push", () => ({ sendToUser }));
vi.mock("./missed-day", () => ({ missedDayMessage }));

import { sendDueNotifications } from "./send-due";

const now = new Date("2026-12-26T13:00:01Z"); // JST 22:00:01
const due = (overrides = {}) => ({
  id: "n1",
  userId: "user-1",
  kind: "MESSAGE",
  message: "日記を書こう",
  time: "22:00",
  nextSendAt: new Date("2026-12-26T13:00:00Z"),
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  prisma.notification.findMany.mockResolvedValue([due()]);
  prisma.notification.updateMany.mockResolvedValue({ count: 1 });
  sendToUser.mockResolvedValue(1);
});

describe("sendDueNotifications", () => {
  it("有効で時刻になった通知だけを対象にする", async () => {
    await sendDueNotifications(now);

    expect(prisma.notification.findMany).toHaveBeenCalledWith({
      where: { enabled: true, nextSendAt: { lte: now } },
    });
  });

  it("文言を送り、次回を翌日の同じ時刻にする", async () => {
    expect(await sendDueNotifications(now)).toBe(1);

    expect(sendToUser).toHaveBeenCalledWith("user-1", "日記を書こう");
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { id: "n1", enabled: true, nextSendAt: new Date("2026-12-26T13:00:00Z") },
      data: { nextSendAt: new Date("2026-12-27T13:00:00Z") },
    });
  });

  it("別の呼び出しが先に処理していたら送らない", async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 0 });

    expect(await sendDueNotifications(now)).toBe(0);
    expect(sendToUser).not.toHaveBeenCalled();
  });

  it("未記入の知らせは、必要なときだけその場で作った文言を送る", async () => {
    prisma.notification.findMany.mockResolvedValue([due({ kind: "MISSED_DAY" })]);

    missedDayMessage.mockResolvedValueOnce(null);
    expect(await sendDueNotifications(now)).toBe(0);
    expect(sendToUser).not.toHaveBeenCalled();

    missedDayMessage.mockResolvedValueOnce("5日目が戻ります");
    expect(await sendDueNotifications(now)).toBe(1);
    expect(sendToUser).toHaveBeenCalledWith("user-1", "5日目が戻ります");
  });

  it("30 分より遅れた通知は送らず、次回へ回す", async () => {
    prisma.notification.findMany.mockResolvedValue([
      due({ nextSendAt: new Date("2026-12-26T12:30:00Z") }),
    ]);

    expect(await sendDueNotifications(now)).toBe(0);
    expect(prisma.notification.updateMany).toHaveBeenCalled();
    expect(sendToUser).not.toHaveBeenCalled();
  });
});
