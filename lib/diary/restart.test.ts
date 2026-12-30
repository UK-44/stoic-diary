// @vitest-environment node
import { describe, expect, it } from "vitest";
import { findRestarts, restartAsOf } from "./restart";

const ms = (jst: string) => new Date(`${jst}:00+09:00`).getTime();
/** 日付と、答えた日時（JST。省略時はその日の 21 時）。 */
const ans = (date: string, at = `${date}T21:00`, kept = true) => ({ date, kept, at: ms(at) });
const ng = (...days: number[]) =>
  days.map((d) => ans(`2027-01-${String(d).padStart(2, "0")}`, undefined, false));
const find = (answered: ReturnType<typeof ans>[], now: string, from = "2026-12-31") =>
  findRestarts(answered, from, ms(now));

describe("findRestarts", () => {
  it("1 日空いただけでは戻さない", () => {
    expect(find([ans("2026-12-31"), ans("2027-01-02")], "2027-01-03T12:00")).toEqual([]);
  });

  it("2 日続けて未回答なら、次の日からやり直しになる", () => {
    expect(find([ans("2026-12-31"), ans("2027-01-03")], "2027-01-03T22:00")).toEqual([
      "2027-01-03",
    ]);
  });

  it("3 日以上空いたら、戻ってきた日からやり直しになる", () => {
    const restarts = find([ans("2026-12-31"), ans("2027-01-05")], "2027-01-06T12:00");

    expect(restartAsOf(restarts, "2027-01-06")).toBe("2027-01-05");
  });

  it("2 日目の翌朝 4 時までは待つ", () => {
    expect(find([ans("2026-12-31")], "2027-01-03T03:59")).toEqual([]);
    expect(find([ans("2026-12-31")], "2027-01-03T04:00")).toEqual(["2027-01-03"]);
  });

  it("日付が変わってから、前日の分にも当日の分にも答えられる", () => {
    for (const date of ["2027-01-02", "2027-01-03"]) {
      const late = ans(date, "2027-01-03T00:30");
      expect(find([ans("2026-12-31"), late], "2027-01-03T12:00")).toEqual([]);
    }
  });

  it("締切を過ぎてからさかのぼって答えても、取り消さない", () => {
    const late = ans("2027-01-02", "2027-01-03T10:00");

    expect(find([ans("2026-12-31"), late], "2027-01-03T12:00")).toEqual(["2027-01-03"]);
  });

  it("NG は 6 日続いても戻さず、OK の無い日が 7 日続いたら戻す", () => {
    const start = [ans("2026-12-31")];

    expect(
      find([...start, ...ng(1, 2, 3, 4, 5, 6), ans("2027-01-07")], "2027-01-08T12:00"),
    ).toEqual([]);
    expect(find([...start, ...ng(1, 2, 3, 4, 5, 6, 7)], "2027-01-08T03:59")).toEqual([]);
    expect(find([...start, ...ng(1, 2, 3, 4, 5, 6, 7)], "2027-01-08T04:00")).toEqual([
      "2027-01-08",
    ]);
  });

  it("NG の合間の 1 日の未回答も、OK の無い日に数える", () => {
    expect(find([ans("2026-12-31"), ...ng(1, 2, 4, 5, 7)], "2027-01-08T12:00")).toEqual([
      "2027-01-08",
    ]);
  });

  it("仕組みを入れる前と、約束する前の空白は数えない", () => {
    expect(find([], "2027-01-01T12:00", "2026-12-01")).toEqual([]);
    expect(find([], "2027-01-11T12:00", "2027-01-10")).toEqual([]);
  });
});

describe("restartAsOf", () => {
  it("その日より後のやり直しは、過去の日付に影響しない", () => {
    expect(restartAsOf(["2027-01-03", "2027-02-01"], "2027-01-02")).toBeNull();
    expect(restartAsOf(["2027-01-03", "2027-02-01"], "2027-01-20")).toBe("2027-01-03");
  });
});
