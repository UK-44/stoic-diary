// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma } = vi.hoisted(() => ({
  prisma: { diaryEntryValue: { findMany: vi.fn() }, diaryComponent: { findUnique: vi.fn() } },
}));
vi.mock("@/lib/db", () => ({ prisma }));

import { missedDayMessage } from "./missed-day";

/** date に、ids の習慣へ OK と答えた記録。 */
const answered = (date: string, ...ids: string[]) => ({
  entry: { date: new Date(`${date}T00:00:00Z`) },
  value: Object.fromEntries(
    ids.map((id) => [id, { name: id, kept: true, trigger: "", at: `${date}T12:00:00.000Z` }]),
  ),
});
const at = (date: string) => missedDayMessage("user-1", new Date(`${date}T21:00:00+09:00`));
const items = (...list: object[]) =>
  prisma.diaryComponent.findUnique.mockResolvedValue({ id: "c", config: { items: list } });
const habit = (id: string, o = {}) => ({
  id,
  name: id,
  since: "2027-01-01",
  addedOn: "2027-01-01",
  ...o,
});

beforeEach(() => {
  vi.clearAllMocks();
  items(habit("a"), habit("b"));
  prisma.diaryEntryValue.findMany.mockResolvedValue([
    answered("2027-01-01", "a", "b"),
    answered("2027-01-02", "a", "b"),
  ]);
});

describe("missedDayMessage", () => {
  it("昨日も今日も答えていない習慣があれば、名前を出さずに知らせる", async () => {
    expect(await at("2027-01-04")).toBe(
      "昨日答えていない習慣が2つあります。今日も答えなければ、最大2日が0に戻ります。",
    );
  });

  it("一部の習慣だけ答えていないときは、その分だけを数える", async () => {
    prisma.diaryEntryValue.findMany.mockResolvedValue([
      answered("2027-01-01", "a", "b"),
      answered("2027-01-02", "a"),
    ]);

    expect(await at("2027-01-03")).toBe(
      "昨日答えていない習慣があります。今日も答えなければ、1日が0に戻ります。",
    );
  });

  it("昨日か今日に答えていれば知らせない", async () => {
    expect(await at("2027-01-02")).toBeNull();
    expect(await at("2027-01-03")).toBeNull();
  });

  it("すでに 0 に戻っている間は、繰り返し知らせない", async () => {
    expect(await at("2027-01-05")).toBeNull();
    expect(await at("2027-01-12")).toBeNull();
  });

  it("仕組みを入れる前の未回答では知らせない", async () => {
    items({ ...habit("a"), since: "2026-12-01", addedOn: "2026-12-30" });
    prisma.diaryEntryValue.findMany.mockResolvedValue([]);

    expect(await at("2026-12-31")).toBeNull();
    expect(await at("2027-01-01")).toContain("0に戻ります");
  });

  it("OK の無い日が 6 日続き、今日も OK でなければ知らせる", async () => {
    items(habit("a"));
    const ng = (d: number) => ({
      ...answered(`2027-01-0${d}`),
      value: { a: { name: "a", kept: false, trigger: "", at: `2027-01-0${d}T12:00:00.000Z` } },
    });
    prisma.diaryEntryValue.findMany.mockResolvedValue([
      answered("2027-01-01", "a"),
      ...[2, 3, 4, 5, 6, 7].map(ng),
    ]);

    expect(await at("2027-01-07")).toBeNull();
    expect(await at("2027-01-08")).toBe(
      "6日続けてOKの無い習慣があります。今日もOKが無ければ、1日が0に戻ります。",
    );
  });

  it("習慣が無い・身についたものだけなら知らせない", async () => {
    items(habit("a", { formedOn: "2027-01-02" }));
    expect(await at("2027-01-04")).toBeNull();

    prisma.diaryComponent.findUnique.mockResolvedValue(null);
    expect(await at("2027-01-04")).toBeNull();
  });
});
