// @vitest-environment node
import { describe, expect, it } from "vitest";
import { countFrom, findRestarts, restartAsOf } from "./restart";

/** 日付と、書いた日時（JST。省略時はその日の 21 時）。 */
const wrote = (date: string, at = `${date}T21:00`) => ({
  date,
  createdAt: new Date(`${at}:00+09:00`),
});
const find = (written: ReturnType<typeof wrote>[], now: string) =>
  findRestarts(written, new Date(`${now}:00+09:00`));

describe("findRestarts", () => {
  it("1 日空いただけでは戻さない", () => {
    expect(find([wrote("2026-12-31"), wrote("2027-01-02")], "2027-01-03T12:00")).toEqual([]);
  });

  it("2 日続けて未記入なら、次の日が 1 日目になる", () => {
    expect(find([wrote("2026-12-31"), wrote("2027-01-03")], "2027-01-03T22:00")).toEqual([
      "2027-01-03",
    ]);
  });

  it("3 日以上空いたら、戻ってきた日が 1 日目になる", () => {
    const restarts = find([wrote("2026-12-31"), wrote("2027-01-05")], "2027-01-06T12:00");

    expect(restartAsOf(restarts, "2027-01-06")).toBe("2027-01-05");
  });

  it("2 日目の翌朝 4 時までは待つ", () => {
    expect(find([wrote("2026-12-31")], "2027-01-03T03:59")).toEqual([]);
    expect(find([wrote("2026-12-31")], "2027-01-03T04:00")).toEqual(["2027-01-03"]);
  });

  it("日付が変わってから、前日の分にも当日の分にも書ける", () => {
    const base = wrote("2026-12-31");
    for (const date of ["2027-01-02", "2027-01-03"]) {
      expect(find([base, wrote(date, "2027-01-03T00:30")], "2027-01-03T12:00")).toEqual([]);
    }
  });

  it("締切を過ぎてからさかのぼって書いても、取り消さない", () => {
    const late = wrote("2027-01-02", "2027-01-03T10:00");

    expect(find([wrote("2026-12-31"), late], "2027-01-03T12:00")).toEqual(["2027-01-03"]);
  });

  it("仕組みを入れる前の空白は数えない", () => {
    expect(find([wrote("2026-12-31")], "2027-01-01T12:00")).toEqual([]);
    expect(find([], "2027-01-01T12:00")).toEqual([]);
  });
});

describe("restartAsOf / countFrom", () => {
  it("その日より後のやり直しは、過去の日付に影響しない", () => {
    expect(restartAsOf(["2027-01-03", "2027-02-01"], "2027-01-02")).toBeNull();
    expect(restartAsOf(["2027-01-03", "2027-02-01"], "2027-01-20")).toBe("2027-01-03");
  });

  it("やり直した後に始めた約束は、約束した日から数える", () => {
    expect(countFrom("2026-11-15", null)).toBe("2026-11-15");
    expect(countFrom("2026-11-15", "2027-01-03")).toBe("2027-01-03");
    expect(countFrom("2027-01-10", "2027-01-03")).toBe("2027-01-10");
  });
});
