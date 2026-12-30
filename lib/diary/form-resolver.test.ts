// @vitest-environment node
import { describe, expect, it } from "vitest";
import { resolveForm } from "./form-resolver";
import type { DayData, DiaryHomeData } from "./types";

type Component = DiaryHomeData["components"][number];
const component = (overrides: Partial<Component>): Component => ({
  componentId: "c1",
  key: "c1",
  name: "メモ",
  type: "RICH_TEXT",
  config: {},
  ...overrides,
});
const day = (values: DayData["values"]): DayData => ({ values, evaluation: null });
const resolve = (
  components: Component[],
  days: Record<string, DayData | null> = {},
  habitChecks: Record<string, string[]> = {},
) => resolveForm(
    { components, habitChecks, habitAnswers: {}, today: "2026-09-24", loadedAt: 0 },
    days, "2026-09-24").components;

describe("resolveForm", () => {
  it("その日の値を項目に紐づけ、値の無い項目は null にする", () => {
    const components = resolve(
      [
        component({ componentId: "c1", name: "今日の目標" }),
        component({ componentId: "c2", name: "メモ" }),
      ],
      { "2026-09-24": day({ c1: "<p>走る</p>" }), "2026-09-23": day({ c2: "<p>前日</p>" }) },
    );

    expect(components.map((c) => [c.name, c.value])).toEqual([
      ["今日の目標", "<p>走る</p>"],
      ["メモ", null],
    ]);
  });

  it("座右の銘 → 習慣 → メモを先頭に固定の名前で並べ、残りは元の順で続ける", () => {
    const components = resolve([
      component({ componentId: "a", key: "c24", name: "独自A" }),
      component({ componentId: "m", key: "memo", name: "旧名" }),
      component({ componentId: "b", key: "c23", name: "独自B" }),
      component({ componentId: "d", key: "abstain", name: "旧名", type: "ABSTAIN" }),
      component({ componentId: "s", key: "shingitai", name: "心技体", type: "SHINGITAI" }),
      component({ componentId: "t", key: "motto", name: "座右の銘", type: "FIXED_MESSAGE" }),
    ]);

    expect(components.map((c) => c.name)).toEqual(["座右の銘", "習慣", "メモ", "独自A", "独自B"]);
    expect(components.map((c) => c.componentId)).toEqual(["t", "d", "m", "a", "b"]);
  });

  it("使うのをやめた心技体は、記録のある日にだけ出す", () => {
    const s = component({ componentId: "s", key: "shingitai", name: "心技体", type: "SHINGITAI" });
    const value = {
      mind: { todos: [], reflection: "<p>動じなかった</p>" },
      skill: { todos: [], reflection: "" },
      body: { todos: [], reflection: "" },
    };

    expect(resolve([s], { "2026-09-24": day({ s: value }) }).map((c) => c.value)).toEqual([value]);
    expect(resolve([s], { "2026-09-23": day({ s: value }) })).toEqual([]);
  });

  it("習慣の進み具合は、手元の答えを優先して数え、身についたかは今日だけ問う", () => {
    const run = { id: "run", name: "走る", since: "2026-07-20", addedOn: "2026-09-23" };
    const data = {
      components: [component({ componentId: "h", type: "ABSTAIN" as const, config: { items: [run] } })],
      habitChecks: {},
      habitAnswers: { run: { "2026-09-23": { kept: true }, "2026-09-24": { kept: false } } },
      today: "2026-09-24",
      loadedAt: 0,
    };
    const days = { "2026-09-24": day({ h: { run: { name: "走る", kept: true, trigger: "" } } }) };

    expect(resolveForm(data, days, "2026-09-24").components[0].progress).toEqual({
      run: { count: 67, streak: 67, restarted: false, ask: true },
    });
    expect(resolveForm(data, days, "2026-09-23").components[0].progress).toEqual({
      run: { count: 66, streak: 66, restarted: false, ask: false },
    });
  });

  it("固定メッセージは設定の文面を message に入れる（他の種類は null）", () => {
    const components = resolve([
      component({ type: "FIXED_MESSAGE", config: { message: "Keep simple." } }),
      component({ type: "FIXED_MESSAGE", config: {} }),
      component({ type: "RICH_TEXT" }),
    ]);

    expect(components.map((c) => c.message)).toEqual(["Keep simple.", "", null]);
  });

  const habits = (componentId: string) =>
    component({
      componentId,
      type: "HABIT",
      config: {
        habits: [
          { id: "run", name: "ランニング", difficulty: "EASY" },
          { id: "read", name: "読書", difficulty: "HARD" },
        ],
      },
    });

  it("習慣は選択日より前にチェックした日数を習慣ごとに数える", () => {
    const [c] = resolve([habits("h")], {}, {
      "h:run": ["2026-08-01", "2026-09-23", "2026-09-24", "2026-09-25"],
      "h:read": ["2026-09-01"],
    });

    expect(c.habit).toEqual([
      { id: "run", name: "ランニング", difficulty: "EASY", targetDays: 21, checkedBefore: 2 },
      { id: "read", name: "読書", difficulty: "HARD", targetDays: 90, checkedBefore: 1 },
    ]);
  });

  it("読み込み済みの日は、サーバー集計ではなく手元の値で数える（二重に数えない）", () => {
    const [c] = resolve(
      [habits("h")],
      {
        "2026-09-21": day({ h: { run: true } }), // 集計にもある
        "2026-09-22": day({ h: { run: false } }), // 手元でチェックを外した
        "2026-09-23": day({ h: { run: true } }), // 手元でチェックした
      },
      { "h:run": ["2026-08-01", "2026-09-21", "2026-09-22"] },
    );

    expect(c.habit![0].checkedBefore).toBe(3);
  });

  it("別の習慣項目のチェックは数えない", () => {
    const components = resolve([habits("h1"), habits("h2")], {}, { "h2:run": ["2026-09-01"] });

    expect(components.map((c) => c.habit?.[0].checkedBefore)).toEqual([0, 1]);
  });

  it("習慣以外の項目は habit が null", () => {
    expect(resolve([component({})])[0].habit).toBeNull();
  });
});
