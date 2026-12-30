import { afterEach, describe, expect, it, vi } from "vitest";
import { askClaude, buildPeriodPrompt } from "./reflection";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("buildPeriodPrompt", () => {
  const base = {
    periodType: "WEEK" as const,
    periodLabel: "2026-09-20 〜 2026-09-26",
    aspiration: null,
    longTermGoal: null,
    longTermGoalDate: null,
    review: {
      goal: "<p>毎日走る</p>",
      wentWell: "",
      couldImprove: "<p>夜更かし</p>",
      nextActions: "",
    },
    filledDays: 5,
    totalDays: 7,
    avgRating: "2.8",
    habits: [
      { name: "ランニング", achieved: false, remaining: 40, targetDays: 66, periodCount: 4 },
      { name: "読書", achieved: true, remaining: 0, targetDays: 21, periodCount: 7 },
    ],
    entries: [
      { date: "2026-09-24", ratingLabel: "良い", preview: "10km 走った" },
      { date: "2026-09-23", ratingLabel: null, preview: "" },
    ],
  };

  it("週なら「週間目標」「来週」を使う", () => {
    const prompt = buildPeriodPrompt(base);

    expect(prompt).toContain("週間目標: 毎日走る");
    expect(prompt).toContain("### 4. 来週やること");
  });

  it("月なら「月間目標」「来月」を使う", () => {
    const prompt = buildPeriodPrompt({ ...base, periodType: "MONTH" });

    expect(prompt).toContain("月間目標: 毎日走る");
    expect(prompt).toContain("### 4. 来月やること");
  });

  it("目指す姿と、対象日つきの長期目標を分けて書き、無ければ見出しを出さない", () => {
    const goals = { aspiration: "静かな人", longTermGoal: "完走", longTermGoalDate: "2027-03-01" };

    expect(buildPeriodPrompt({ ...base, ...goals })).toContain(
      "# 目指す姿\n静かな人\n\n# 長期目標\n完走（〜2027-03-01）",
    );
    expect(buildPeriodPrompt({ ...base, ...goals, longTermGoalDate: null })).toContain(
      "# 長期目標\n完走\n",
    );
    expect(buildPeriodPrompt({ ...base, longTermGoal: "  " })).not.toMatch(/# (目指す姿|長期目標)/);
  });

  it("振り返りは記入のある項目だけを含める", () => {
    const prompt = buildPeriodPrompt(base);

    expect(prompt).toContain("もっと改善できたこと: 夜更かし");
    expect(prompt).not.toContain("うまくできたこと:");
  });

  it("指標（記入日数・平均評価）を含める", () => {
    expect(buildPeriodPrompt(base)).toContain("記入: 5/7日 / 平均評価: 2.8");
  });

  it("習慣は達成済みと未達成で書き分ける", () => {
    const prompt = buildPeriodPrompt(base);

    expect(prompt).toContain("ランニング: この期間 4日 / 目標まで残り40日（目標66日）");
    expect(prompt).toContain("読書: 目標達成（21日）");
  });

  it("習慣が無ければ習慣状況の見出しを出さない", () => {
    expect(buildPeriodPrompt({ ...base, habits: [] })).not.toContain("# 習慣状況");
  });

  it("日記は評価つきで並べ、本文の無い日は「（本文なし）」と書く", () => {
    const prompt = buildPeriodPrompt(base);

    expect(prompt).toContain("- 2026-09-24: [良い] 10km 走った");
    expect(prompt).toContain("- 2026-09-23: （本文なし）");
  });

  it("日記が無ければ日記の見出しを出さない", () => {
    expect(buildPeriodPrompt({ ...base, entries: [] })).not.toContain("# この期間の日記");
  });
});

describe("askClaude", () => {
  const BACK = "https%3A%2F%2Fdiary.example%2Freflection";
  const SHORTCUT = `shortcuts://x-callback-url/run-shortcut?name=AskClaude&input=clipboard&x-success=${BACK}&x-error=${BACK}`;

  function setup({ userAgent, maxTouchPoints = 0, writeText = vi.fn().mockResolvedValue(undefined) }: {
    userAgent: string;
    maxTouchPoints?: number;
    writeText?: ReturnType<typeof vi.fn>;
  }) {
    const assign = vi.fn();
    vi.stubGlobal("navigator", { userAgent, maxTouchPoints, clipboard: { writeText } });
    const open = vi.fn();
    vi.stubGlobal("window", { open, location: { assign, origin: "https://diary.example" } });
    return { writeText, open, assign };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("Mac ではコピーして Claude を新しいタブで開く", async () => {
    const { writeText, open, assign } = setup({ userAgent: "Mozilla/5.0 (Macintosh)" });

    await expect(askClaude("プロンプト")).resolves.toBe("copied");

    expect(writeText).toHaveBeenCalledWith("プロンプト");
    expect(open).toHaveBeenCalledWith("https://claude.ai/new", "_blank", "noopener");
    expect(assign).not.toHaveBeenCalled();
  });

  it.each([
    ["iPhone", { userAgent: "Mozilla/5.0 (iPhone)" }],
    ["iPad（Mac を名乗る）", { userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 5 }],
  ])("%s ではコピーが終わってからショートカットを実行する", async (_, device) => {
    let copied = () => {};
    const writeText = vi.fn(() => new Promise<void>((resolve) => (copied = resolve)));
    const { open, assign } = setup({ ...device, writeText });

    const result = askClaude("プロンプト");
    expect(writeText).toHaveBeenCalledWith("プロンプト");
    expect(assign).not.toHaveBeenCalled();

    copied();
    await expect(result).resolves.toBe("shortcut");
    expect(assign).toHaveBeenCalledWith(SHORTCUT);
    expect(open).not.toHaveBeenCalled();
  });

  it("iPhone でコピーに失敗したら、ショートカットを実行しない", async () => {
    const { assign } = setup({
      userAgent: "Mozilla/5.0 (iPhone)",
      writeText: vi.fn().mockRejectedValue(new Error("denied")),
    });

    await expect(askClaude("プロンプト")).resolves.toBe("failed");
    expect(assign).not.toHaveBeenCalled();
  });
});
