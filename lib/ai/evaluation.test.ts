import { describe, expect, it } from "vitest";
import { RUBRIC } from "@/lib/diary/evaluation";
import type { DayData, ResolvedComponent } from "@/lib/diary/types";
import { buildEvaluationInput, EVALUATION_SYSTEM, EvaluationSchema } from "./evaluation";

const component = (o: Partial<ResolvedComponent>): ResolvedComponent => ({
  componentId: "c",
  key: "c",
  name: "項目",
  type: "RICH_TEXT",
  config: {},
  message: null,
  value: null,
  habit: null,
  progress: null,
  ...o,
});
const since = "2026-09-01";
const progress = (count: number, streak: number) => ({ count, streak, restarted: false, ask: false });
const habits = component({
  componentId: "ab",
  name: "習慣",
  type: "ABSTAIN",
  config: {
    items: [
      { id: "run", name: "走る", cue: "起きたら", since },
      { id: "sns", name: "SNS を見ない", since },
      { id: "read", name: "本を読む", since },
    ],
  },
  progress: { run: progress(12, 4), sns: progress(3, 0), read: progress(0, 0) },
  value: {
    run: { name: "走る", kept: true, trigger: "", note: "軽かった" },
    sns: { name: "SNS を見ない", kept: false, trigger: "寝る前に暇だった" },
  },
});
const base = {
  dateKey: "2026-09-24",
  aspiration: "静かな人",
  longTermGoal: "フルマラソン完走",
  longTermGoalDate: "2027-03-01",
  components: [habits, component({ name: "メモ", value: "<ul><li><p>早く寝る</p></li></ul>" })],
  days: {} as Record<string, DayData | null>,
};
const block = (text: string, name: string) =>
  text.match(new RegExp(`<${name}[^>]*>\\n([\\s\\S]*?)\\n</${name}>`))?.[1];

describe("buildEvaluationInput", () => {
  it("目指す姿と期限つきの長期目標を渡し、無ければ書かない", () => {
    const text = buildEvaluationInput(base);
    expect(block(text, "目指す姿")).toBe("静かな人");
    expect(text).toContain('<長期目標 期限="2027-03-01">\nフルマラソン完走\n</長期目標>');

    const none = { aspiration: null, longTermGoal: " ", longTermGoalDate: null };
    expect(buildEvaluationInput({ ...base, ...none })).not.toMatch(/目指す姿|長期目標/);
  });

  it("習慣は、数えた結果と、OK・NG・未回答の別を書く", () => {
    expect(block(buildEvaluationInput(base), "今日の記録")).toBe(
      [
        "【習慣】回答 2/3、OK 1、NG 1（守った割合 50%）",
        "- [OK] 起きたら → 走る（通算12日・連続4日）（メモ: 軽かった）",
        "- [NG] SNS を見ない（きっかけ: 寝る前に暇だった）",
        "- [未回答] 本を読む",
        "",
        "【メモ】",
        "早く寝る",
      ].join("\n"),
    );
  });

  it("一覧から消した習慣も、答えた日の記録には含める", () => {
    const value = { old: { name: "前の習慣", kept: true, trigger: "" } };
    const text = buildEvaluationInput({ ...base, components: [{ ...habits, value }] });
    expect(text).toContain("回答 1/4、OK 1、NG 0（守った割合 100%）");
    expect(text).toContain("- [OK] 前の習慣");
  });

  it("空の項目と座右の銘は渡さない", () => {
    const text = buildEvaluationInput({
      ...base,
      components: [
        component({ name: "座右の銘", type: "FIXED_MESSAGE", message: "Keep simple." }),
        component({ name: "空の項目", value: "<p></p>" }),
        component({ name: "メモ", value: "<p>書いた</p>" }),
      ],
    });
    expect(text).not.toMatch(/座右の銘|Keep simple|空の項目/);
  });

  it("心技体のあった日は、やることの済・未も渡す", () => {
    const part = { todos: [], reflection: "" };
    const value = { mind: part, skill: { ...part, todos: [{ text: "設計", checked: true }] }, body: part };
    const text = buildEvaluationInput({
      ...base,
      components: [component({ name: "心技体", type: "SHINGITAI", value })],
    });
    expect(text).toContain("【心技体】\n＜技＞\n- [済] 設計");
  });

  it("直近 7 日の結果を渡す（当日と 8 日前は含めない）", () => {
    const evaluation = {
      score: 3,
      headline: "h",
      review: "r",
      evaluatedAt: "",
      stale: false,
    };
    const answered = { values: { ab: habits.value! }, evaluation: null };
    const text = buildEvaluationInput({
      ...base,
      days: {
        "2026-09-16": answered,
        "2026-09-17": answered,
        "2026-09-20": { values: { memo: "だけ" }, evaluation: null },
        "2026-09-23": { ...answered, evaluation },
        "2026-09-24": answered,
      },
    });
    const ng = "OK 1・NG 1 / NG: SNS を見ない（きっかけ: 寝る前に暇だった）";
    expect(block(text, "直近7日")).toBe(`2026-09-17（木） ${ng}\n2026-09-23（水） 評価3 / ${ng}`);
    expect(block(text, "最近の講評")).toBe("2026-09-23（水） h\nr");
  });

  it("直近の日は、メモ（長ければ途中まで）も渡し、点なしの日の講評は渡さない", () => {
    const evaluation = {
      score: null,
      headline: "h",
      review: "r",
      evaluatedAt: "",
      stale: false,
    };
    const text = buildEvaluationInput({
      ...base,
      days: {
        "2026-09-21": { values: { c: "<p>眠い</p><p>早く寝る</p>" }, evaluation },
        "2026-09-22": { values: { c: `<p>${"あ".repeat(201)}</p>` }, evaluation: null },
      },
    });
    expect(block(text, "直近7日")).toBe(
      [
        "2026-09-21（月） メモ: 眠い 早く寝る",
        `2026-09-22（火） メモ: ${"あ".repeat(200)}…`,
      ].join("\n"),
    );
    expect(text).not.toContain("最近の講評");
  });

  it("最近の講評は、新しいほうから 3 日分だけ渡す", () => {
    const reviewed = (n: number): DayData => ({
      values: {},
      evaluation: { score: 3, headline: `h${n}`, review: `r${n}`, evaluatedAt: "", stale: false },
    });
    const days = Object.fromEntries([18, 19, 21, 23].map((d) => [`2026-09-${d}`, reviewed(d)]));
    expect(block(buildEvaluationInput({ ...base, days }), "最近の講評")).toBe(
      "2026-09-19（土） h19\nr19\n\n2026-09-21（月） h21\nr21\n\n2026-09-23（水） h23\nr23",
    );
  });

  it("今日 NG の習慣は、直近でも NG だった日数と、連続かどうかを渡す", () => {
    const day = (kept: boolean): DayData => ({
      values: { ab: { sns: { name: "SNS を見ない", kept, trigger: "" } } },
      evaluation: null,
    });
    const components = [{ ...habits, componentId: "ab" }];
    const line = (days: Record<string, DayData | null>) =>
      block(buildEvaluationInput({ ...base, components, days }), "今日の記録")!.split("\n")[2];

    const ng = "- [NG] SNS を見ない（きっかけ: 寝る前に暇だった）";
    expect(line({ "2026-09-23": day(true) })).toBe(ng);
    expect(line({ "2026-09-21": day(false), "2026-09-22": day(false), "2026-09-23": day(true) })).toBe(
      `${ng}（今日を含む8日間でNG 3日、前日は守れた）`,
    );
    const all = Object.fromEntries([17, 18, 19, 20, 21, 22, 23].map((d) => [`2026-09-${d}`, day(false)]));
    expect(line(all)).toBe(`${ng}（今日を含む8日間でNG 8日、今日まで連続8日）`);
    // 前日が未記入なら、守れたとも連続とも書かない。
    expect(line({ "2026-09-22": day(false) })).toBe(`${ng}（今日を含む8日間でNG 2日）`);
  });

  it("前日の評価や直近の記録が無ければ、その欄を書かない", () => {
    expect(buildEvaluationInput(base)).not.toMatch(/直近7日|最近の講評/);
  });
});

it("指示には 5 段階すべての基準がある", () => {
  for (const n of [1, 2, 3, 4, 5]) {
    expect(EVALUATION_SYSTEM).toContain(`\n${n} ${RUBRIC[n]!.criterion}\n`);
  }
});

it("点は 1〜5 の整数か、点なしだけを受け付ける", () => {
  const output = { draft: "d", review: "r", headline: "h" };
  const valid = (score: number | null) => EvaluationSchema.safeParse({ ...output, score }).success;
  expect([0, 1, 2.5, 5, 6, null].map(valid)).toEqual([false, true, false, true, false, true]);
});
