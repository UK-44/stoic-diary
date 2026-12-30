// @vitest-environment node
import { describe, expect, it } from "vitest";
import { shiftDateKey } from "@/lib/date";
import { groupAnswers, habitProgress, type HabitAnswers } from "./progress";
import type { AbstainItem } from "./types";

const item = (o: Partial<AbstainItem> = {}): AbstainItem => ({
  id: "run",
  name: "走る",
  since: "2027-01-01",
  addedOn: "2027-01-01",
  ...o,
});
/** from から n 日続けて、その日のうちに OK と答えた記録。 */
const oks = (from: string, n: number): HabitAnswers =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => {
      const date = shiftDateKey(from, i);
      return [date, { kept: true, at: `${date}T12:00:00.000Z` }];
    }),
  );
const at = (it: AbstainItem, answers: HabitAnswers, date: string) =>
  habitProgress(it, answers, date, Date.parse(`${date}T13:00:00Z`));

describe("habitProgress", () => {
  it("OK の回数だけ進み、NG と 1 日の未回答では進みも戻りもしない", () => {
    const answers: HabitAnswers = { ...oks("2027-01-01", 5), "2027-01-02": { kept: false } };
    delete answers["2027-01-04"];

    expect(at(item(), answers, "2027-01-05")).toEqual({
      count: 3,
      streak: 1,
      restarted: false,
      ask: false,
    });
  });

  it("連続日数は NG か未回答で切れ、今日まだ答えていないだけでは切れない", () => {
    const answers: HabitAnswers = oks("2027-01-01", 5);
    const streakOn = (a: HabitAnswers, date: string, now = date) =>
      habitProgress(item(), a, date, Date.parse(`${now}T13:00:00Z`)).streak;

    expect(streakOn(answers, "2027-01-05")).toBe(5);
    expect(streakOn(answers, "2027-01-06")).toBe(5);
    expect(streakOn(answers, "2027-01-06", "2027-01-07")).toBe(0); // 答えないまま過ぎた日
    expect(streakOn({ ...answers, "2027-01-06": { kept: false } }, "2027-01-06")).toBe(0);
    expect(streakOn({ ...answers, "2027-01-03": { kept: false } }, "2027-01-05")).toBe(2);
    // 登録前から続けている分も、途切れていなければつなげる。
    const early = item({ since: "2026-12-22" });
    expect(at(early, answers, "2027-01-05").streak).toBe(15);
    expect(at(early, { ...answers, "2027-01-01": { kept: false } }, "2027-01-05").streak).toBe(4);
  });

  it("2 日続けて答えなければ 0 に戻り、その後の OK から数える", () => {
    const answers = { ...oks("2027-01-01", 10), ...oks("2027-01-13", 2) };

    expect(at(item(), oks("2027-01-01", 10), "2027-01-13")).toMatchObject({
      count: 0,
      restarted: true,
    });
    expect(at(item(), answers, "2027-01-14")).toMatchObject({ count: 2, restarted: true });
    // 過去の日付を開いたときは、その時点の数を出す。
    expect(
      habitProgress(item(), answers, "2027-01-10", Date.parse("2027-01-14T13:00:00Z")).count,
    ).toBe(10);
  });

  it("登録する前から続けている分は、守ってきたものとして数える", () => {
    const it = item({ since: "2026-12-22", addedOn: "2027-01-01" });

    expect(at(it, oks("2027-01-01", 2), "2027-01-02").count).toBe(12);
    expect(at(it, oks("2027-01-01", 2), "2027-01-05").count).toBe(0);
  });

  it("addedOn の無い習慣は 2026-12-30 に登録したものとして扱う", () => {
    const it = item({ since: "2026-12-20", addedOn: undefined });

    expect(at(it, { "2026-12-30": { kept: true } }, "2026-12-30").count).toBe(11);
  });

  it("66 回で問い、「まだ」のあとは OK が 22 回増えたらもう一度問う", () => {
    expect(at(item(), oks("2027-01-01", 65), "2027-03-06").ask).toBe(false);
    expect(at(item(), oks("2027-01-01", 66), "2027-03-07").ask).toBe(true);

    const notYet = item({ notYetOn: "2027-03-07" });
    expect(at(notYet, oks("2027-01-01", 87), "2027-03-28").ask).toBe(false);
    expect(at(notYet, oks("2027-01-01", 88), "2027-03-29").ask).toBe(true);
  });

  it("身についた習慣は、その日の数で止まり、答えなくても戻らない", () => {
    const formed = item({ formedOn: "2027-03-07" });

    expect(at(formed, oks("2027-01-01", 66), "2027-06-01")).toEqual({
      count: 66,
      streak: 66,
      restarted: false,
      ask: false,
    });
  });
});

describe("groupAnswers", () => {
  it("日ごとの値を習慣ごとにまとめ、習慣でない値は無視する", () => {
    const a = { name: "x", kept: true, trigger: "", at: "2027-01-01T12:00:00.000Z" };

    expect(
      groupAnswers([
        { date: "2027-01-01", value: { run: a, sns: { name: "y", kept: false, trigger: "" } } },
        { date: "2027-01-02", value: "<p>メモ</p>" },
      ]),
    ).toEqual({
      run: { "2027-01-01": { kept: true, at: "2027-01-01T12:00:00.000Z" } },
      sns: { "2027-01-01": { kept: false } },
    });
  });
});
