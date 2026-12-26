// @vitest-environment node
import { describe, expect, it } from "vitest";
import { isTime, nextOccurrence } from "./schedule";

describe("isTime", () => {
  it.each(["00:00", "09:05", "23:59"])("%s は時刻", (t) => expect(isTime(t)).toBe(true));
  it.each(["", "24:00", "9:05", "12:60", "12:00:00"])("%s は不正", (t) =>
    expect(isTime(t)).toBe(false),
  );
});

describe("nextOccurrence", () => {
  const next = (time: string, now: string) => nextOccurrence(time, new Date(now)).toISOString();

  it("まだ来ていない時刻なら今日（JST）", () => {
    expect(next("22:00", "2026-12-26T12:59:59Z")).toBe("2026-12-26T13:00:00.000Z");
  });

  it("ちょうど、または過ぎた時刻なら翌日", () => {
    expect(next("22:00", "2026-12-26T13:00:00Z")).toBe("2026-12-27T13:00:00.000Z");
    expect(next("22:00", "2026-12-26T14:59:00Z")).toBe("2026-12-27T13:00:00.000Z");
  });

  it("JST では日付が変わっている時間帯（UTC の夕方）でも正しい日になる", () => {
    // JST 2026-12-27 00:30
    expect(next("07:00", "2026-12-26T15:30:00Z")).toBe("2026-12-26T22:00:00.000Z");
    expect(next("00:00", "2026-12-26T15:30:00Z")).toBe("2026-12-27T15:00:00.000Z");
  });
});
