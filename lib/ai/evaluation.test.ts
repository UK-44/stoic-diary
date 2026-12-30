import { describe, expect, it } from "vitest";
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

  it("直近 7 日の結果と、前日の一手を渡す（当日と 8 日前は含めない）", () => {
    const evaluation = {
      score: 3,
      headline: "h",
      review: "r",
      nextAction: "21時に充電器を居間へ置く",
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
    expect(block(text, "昨日の一手")).toBe("21時に充電器を居間へ置く");
  });

  it("前日の評価や直近の記録が無ければ、その欄を書かない", () => {
    expect(buildEvaluationInput(base)).not.toMatch(/直近7日|昨日の一手/);
  });
});

it("指示には 5 段階すべての基準がある", () => {
  for (const label of ["1 流された:", "2 甘い:", "3 及第:", "4 良い:", "5 最高傑作:"]) {
    expect(EVALUATION_SYSTEM).toContain(label);
  }
});

it("点は 1〜5 の整数か、点なしだけを受け付ける", () => {
  const output = { review: "r", headline: "h", next_action: "n" };
  const valid = (score: number | null) => EvaluationSchema.safeParse({ ...output, score }).success;
  expect([0, 1, 2.5, 5, 6, null].map(valid)).toEqual([false, true, false, true, false, true]);
});
