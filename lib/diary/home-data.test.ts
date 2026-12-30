// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma } = vi.hoisted(() => ({
  prisma: {
    diaryComponent: { findMany: vi.fn() },
    diaryEntry: { findMany: vi.fn() },
    diaryEntryValue: { findMany: vi.fn() },
    dayEvaluation: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/db", () => ({ prisma }));

import { loadDiaryHome } from "./home-data";

const utc = (key: string) => new Date(`${key}T00:00:00Z`);
const at = (time: string) => new Date(`2026-09-21T${time}:00Z`);
const evaluation = { score: 4, headline: "h", review: "r", nextAction: "n" };
const load = () => loadDiaryHome("user-1", "2026-09-20", "2026-09-22");

beforeEach(() => {
  vi.clearAllMocks();
  prisma.diaryComponent.findMany.mockResolvedValue([
    { id: "c1", key: "memo", name: "メモ", type: "RICH_TEXT", config: null },
  ]);
  prisma.diaryEntry.findMany.mockResolvedValue([
    { id: "e0", date: utc("2026-08-01"), updatedAt: at("10:00") },
    { id: "e1", date: utc("2026-09-21"), updatedAt: at("10:00") },
  ]);
  prisma.dayEvaluation.findMany.mockResolvedValue([]);
  prisma.diaryEntryValue.findMany.mockImplementation(async ({ where }) =>
    where.component
      ? [
          { entryId: "e0", componentId: "h", value: { run: true, read: false } },
          { entryId: "e1", componentId: "h", value: { run: true } },
          { entryId: "e1", componentId: "h2", value: null },
        ]
      : [{ entryId: "e1", componentId: "c1", value: "<p>本文</p>" }],
  );
});

describe("loadDiaryHome", () => {
  it("期間の全日付を返す（未記入の日は null）", async () => {
    expect((await load()).days).toEqual({
      "2026-09-20": null,
      "2026-09-21": { values: { c1: "<p>本文</p>" }, evaluation: null },
      "2026-09-22": null,
    });
  });

  it.each([
    ["日記を保存したあとに評価したなら最新", "11:00", false],
    ["評価したあとに日記を保存したなら古い", "09:00", true],
  ])("%s", async (_, evaluatedAt, stale) => {
    prisma.dayEvaluation.findMany.mockResolvedValue([
      { entryId: "e1", ...evaluation, evaluatedAt: at(evaluatedAt) },
    ]);

    expect((await load()).days["2026-09-21"]?.evaluation).toEqual({
      ...evaluation,
      evaluatedAt: at(evaluatedAt).toISOString(),
      stale,
    });
  });

  it("記入済みの日付と習慣のチェック日は全期間ぶん返す", async () => {
    const data = await load();

    expect(data.entryDates).toEqual(["2026-08-01", "2026-09-21"]);
    expect(data.habitChecks).toEqual({ "h:run": ["2026-08-01", "2026-09-21"] });
  });

  it("項目を並び順で返す（未設定の config は空）", async () => {
    const data = await load();

    expect(prisma.diaryComponent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "user-1" }, orderBy: { order: "asc" } }),
    );
    expect(data.components).toEqual([
      { componentId: "c1", key: "memo", name: "メモ", type: "RICH_TEXT", config: {} },
    ]);
  });

  it("どのクエリもログイン中ユーザーのデータに絞る", async () => {
    await load();

    expect(prisma.diaryEntry.findMany.mock.calls[0][0].where).toEqual({ userId: "user-1" });
    const byEntry = [prisma.diaryEntryValue.findMany, prisma.dayEvaluation.findMany];
    for (const [{ where }] of byEntry.flatMap((f) => f.mock.calls)) {
      expect(where.entry.userId).toBe("user-1");
    }
  });

  it("クエリを直列に待たず、すべて同時に始める", () => {
    void load();

    expect(prisma.diaryComponent.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.diaryEntry.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.diaryEntryValue.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.dayEvaluation.findMany).toHaveBeenCalledTimes(1);
  });
});
