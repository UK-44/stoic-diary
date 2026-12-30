// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma } = vi.hoisted(() => ({
  prisma: { diaryEntry: { findMany: vi.fn() }, diaryComponent: { findUnique: vi.fn() } },
}));
vi.mock("@/lib/db", () => ({ prisma }));

import { missedDayMessage } from "./missed-day";

const entry = (date: string) => ({
  date: new Date(`${date}T00:00:00Z`),
  createdAt: new Date(`${date}T12:00:00Z`),
});
const at = (date: string) => missedDayMessage("user-1", new Date(`${date}T21:00:00+09:00`));

beforeEach(() => {
  vi.clearAllMocks();
  prisma.diaryEntry.findMany.mockResolvedValue([entry("2026-12-31"), entry("2027-01-01")]);
  prisma.diaryComponent.findUnique.mockResolvedValue({
    config: {
      items: [
        { id: "a", name: "x", since: "2026-12-30" },
        { id: "b", name: "y", since: "2027-01-01" },
      ],
    },
  });
});

describe("missedDayMessage", () => {
  it("昨日も今日も未記入なら、いちばん長い日数を添えて知らせる", async () => {
    expect(await at("2027-01-03")).toBe(
      "昨日の日記が未記入です。今日も書かなければ、5日目の習慣が1日目に戻ります。",
    );
  });

  it("昨日か今日のどちらかを書いていれば知らせない", async () => {
    expect(await at("2027-01-01")).toBeNull();
    expect(await at("2027-01-02")).toBeNull();
  });

  it("すでに 1 日目に戻っている間は、繰り返し知らせない", async () => {
    expect(await at("2027-01-04")).toBeNull();
    expect(await at("2027-01-10")).toBeNull();
  });

  it("習慣を決めていなければ知らせない", async () => {
    prisma.diaryComponent.findUnique.mockResolvedValue({ config: {} });

    expect(await at("2027-01-03")).toBeNull();
  });

  it("仕組みを入れる前の未記入では知らせない", async () => {
    prisma.diaryEntry.findMany.mockResolvedValue([]);

    expect(await at("2026-12-31")).toBeNull();
  });
});
