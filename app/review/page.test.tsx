import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

const { prisma } = vi.hoisted(() => ({
  prisma: {
    diaryEntry: { findMany: vi.fn() },
    periodReview: { findUnique: vi.fn() },
    diaryComponent: { findMany: vi.fn() },
    diaryEntryValue: { findMany: vi.fn() },
    dayEvaluation: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/db", () => ({ prisma }));
vi.mock("@/lib/settings/actions", () => ({}));
vi.mock("@/lib/auth", () => ({
  requireUserId: vi.fn(async () => "user-1"),
  requireUser: vi.fn(async () => ({ id: "user-1", longTermGoal: null, longTermGoalDate: null })),
}));
vi.mock("@/components/review/PeriodReflection", () => ({
  PeriodReflection: (props: object) => (
    <pre data-testid="period-reflection">{JSON.stringify(props)}</pre>
  ),
}));
vi.mock("@/components/ai/AiReflectionButton", () => ({
  AiReflectionButton: ({ prompt }: { prompt: string }) => <pre data-testid="ai-prompt">{prompt}</pre>,
}));

import ReviewPage from "./page";

const utc = (key: string) => new Date(`${key}T00:00:00Z`);
type Entry = { key: string; score: number | null; text: string; rating: number | null };
/** score = AI 評価、rating = 以前の自己評価 */
const entry = (key: string, score: number | null, text = "", rating: number | null = null): Entry => ({
  key,
  score,
  text,
  rating,
});
type Checked = { key: string; componentId: string; value: Record<string, unknown> };

/** 期間内のエントリと習慣のチェックを DB の返り値として用意する（エントリ ID は日付）。 */
function mockDiary({ entries = [], habits = [] }: { entries?: Entry[]; habits?: Checked[] }) {
  prisma.diaryEntry.findMany.mockImplementation(async ({ where }) => {
    const rating = new Map<string, number | null>([
      ...habits.map((h) => [h.key, null] as const),
      ...entries.map((e) => [e.key, e.rating] as const),
    ]);
    return [...rating]
      .map(([key, r]) => ({ id: key, date: utc(key), rating: r }))
      .filter((e) => e.date >= where.date.gte && e.date <= where.date.lte);
  });
  prisma.dayEvaluation.findMany.mockResolvedValue(
    entries.flatMap((e) => (e.score === null ? [] : [{ entryId: e.key, score: e.score }])),
  );
  prisma.diaryEntryValue.findMany.mockResolvedValue([
    ...entries.map((e) => ({ entryId: e.key, componentId: "text", value: e.text })),
    ...habits.map((h) => ({ entryId: h.key, componentId: h.componentId, value: h.value })),
  ]);
}

async function renderReview(params: { period?: string; start?: string } = {}) {
  render(await ReviewPage({ searchParams: Promise.resolve(params) }));
}

const section = (heading: string) => screen.getByText(heading).closest("section")!;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-24T03:00:00Z")); // JST 2026-09-24（木）
  prisma.diaryEntry.findMany.mockResolvedValue([]);
  prisma.periodReview.findUnique.mockResolvedValue(null);
  prisma.diaryComponent.findMany.mockResolvedValue([]);
  prisma.diaryEntryValue.findMany.mockResolvedValue([]);
  prisma.dayEvaluation.findMany.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Review ページ（期間）", () => {
  it("期間指定が無ければ今週（日曜始まり）を表示する", async () => {
    await renderReview();

    expect(screen.getByText("2026-09-20 〜 2026-09-26")).toBeInTheDocument();
    expect(prisma.diaryEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-1", date: { gte: utc("2026-09-20"), lte: utc("2026-09-26") } },
      }),
    );
  });

  it("period=month なら今月を表示する", async () => {
    await renderReview({ period: "month" });

    expect(screen.getByText("2026年9月")).toBeInTheDocument();
    expect(prisma.diaryEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-1", date: { gte: utc("2026-09-01"), lte: utc("2026-09-30") } },
      }),
    );
  });

  it("start を指定するとその期間を表示する", async () => {
    await renderReview({ start: "2026-08-30" });
    expect(screen.getByText("2026-08-30 〜 2026-09-05")).toBeInTheDocument();
  });

  it("start が不正なら今週を表示する", async () => {
    await renderReview({ start: "last-week" });

    expect(screen.getByText("2026-09-20 〜 2026-09-26")).toBeInTheDocument();
  });

  it("週の 前へ / 次へ は 1 週間前後を指す", async () => {
    await renderReview();

    expect(screen.getByRole("link", { name: "← 前へ" })).toHaveAttribute(
      "href",
      "/review?period=week&start=2026-09-13",
    );
    expect(screen.getByRole("link", { name: "次へ →" })).toHaveAttribute(
      "href",
      "/review?period=week&start=2026-09-27",
    );
  });

  it("月の 前へ / 次へ は年をまたいで前後の月を指す", async () => {
    await renderReview({ period: "month", start: "2026-12-01" });

    expect(screen.getByRole("link", { name: "← 前へ" })).toHaveAttribute(
      "href",
      "/review?period=month&start=2026-11-01",
    );
    expect(screen.getByRole("link", { name: "次へ →" })).toHaveAttribute(
      "href",
      "/review?period=month&start=2027-01-01",
    );
  });

  it("選択中の期間タブを強調する", async () => {
    await renderReview({ period: "month" });

    expect(screen.getByRole("link", { name: "1ヶ月" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "1週間" })).not.toHaveAttribute("aria-current");
  });
});

describe("Review ページ（サマリー・日記一覧）", () => {
  it("記入日数と平均評価（小数 1 桁、未評価の日は除く）を表示する", async () => {
    mockDiary({ entries: [
      entry("2026-09-24", 4),
      entry("2026-09-22", 3),
      entry("2026-09-21", null),
      entry("2026-09-20", 3),
    ] });

    await renderReview();

    expect(screen.getByText(/^記入/).parentElement).toHaveTextContent("記入 4 / 7 日");
    expect(screen.getByText(/^平均評価/)).toHaveTextContent("平均評価 3.3");
  });

  it("評価のある日が無ければ平均評価は —", async () => {
    mockDiary({ entries: [entry("2026-09-24", null)] });

    await renderReview();

    expect(screen.getByText(/^平均評価/)).toHaveTextContent("平均評価 —");
  });

  it("期間内の日記を、その日へのリンクとして評価・プレビューつきで一覧表示する", async () => {
    mockDiary({ entries: [
      entry("2026-09-24", 4, "<p>10km 走った</p>"),
      entry("2026-09-22", null, "<p>休養</p>"),
    ] });

    await renderReview();

    const list = within(section("この期間の日記"));
    const first = list.getByRole("link", { name: /2026-09-24/ });
    expect(first).toHaveAttribute("href", "/?d=2026-09-24");
    expect(first).toHaveTextContent("10km 走った");
    expect(first).toHaveTextContent("4 良い");
    expect(list.getByRole("link", { name: /2026-09-22/ })).toHaveTextContent("休養");
  });

  it("以前の自己評価は一覧にだけ残し、平均や推移には混ぜない", async () => {
    mockDiary({ entries: [entry("2026-09-24", 5), entry("2026-09-22", null, "", 1)] });

    await renderReview();

    const list = within(section("この期間の日記"));
    expect(list.getByRole("link", { name: /2026-09-22/ })).toHaveTextContent("自己評価 悪い");
    expect(screen.getByText(/^平均評価/)).toHaveTextContent("平均評価 5.0");
    expect(screen.getByTitle("2026-09-22")).toBeInTheDocument(); // 点なし
  });

  it("期間内の記入が無ければ案内を表示する", async () => {
    await renderReview();

    expect(screen.getByText("この期間の記入はありません。")).toBeInTheDocument();
  });

  it("保存済みの振り返りを期間つきで入力欄に渡す（無ければ空文字）", async () => {
    prisma.periodReview.findUnique.mockResolvedValue({
      goal: "<p>毎日走る</p>",
      wentWell: null,
      couldImprove: "<p>夜更かし</p>",
      nextActions: null,
    });

    await renderReview();

    expect(prisma.periodReview.findUnique).toHaveBeenCalledWith({
      where: {
        userId_periodType_periodStart: {
          userId: "user-1",
          periodType: "WEEK",
          periodStart: utc("2026-09-20"),
        },
      },
    });
    expect(JSON.parse(screen.getByTestId("period-reflection").textContent!)).toEqual({
      periodType: "WEEK",
      periodStart: "2026-09-20",
      initial: { goal: "<p>毎日走る</p>", wentWell: "", couldImprove: "<p>夜更かし</p>", nextActions: "" },
    });
  });

  it("AI 振り返りのプロンプトに期間・指標・日記を含める", async () => {
    mockDiary({ entries: [entry("2026-09-24", 3, "<p>10km 走った</p>")] });

    await renderReview();

    const prompt = screen.getByTestId("ai-prompt").textContent!;
    expect(prompt).toContain("# 2026-09-20 〜 2026-09-26 の振り返り");
    expect(prompt).toContain("記入: 1/7日 / 平均評価: 3.0（5段階）");
    expect(prompt).toContain("- 2026-09-24: [3 及第] 10km 走った");
  });
});

describe("Review ページ（習慣の全記録）", () => {
  const habit = (id: string, name: string, o = {}) => ({ id, name, since: "2026-12-30", ...o });
  const answer = (kept: boolean, trigger = "") => ({ name: "x", kept, trigger, note: kept ? "" : "次は本を開く" });

  it("取り組み中と身についた習慣を分けて残し、AI にも期間の結果を渡す", async () => {
    vi.setSystemTime(new Date("2027-01-02T03:00:00Z"));
    prisma.diaryComponent.findMany.mockResolvedValue([
      {
        id: "ab",
        type: "ABSTAIN",
        config: {
          items: [
            habit("sns", "SNS を見ない", { cue: "寝る前" }),
            habit("read", "本を読む"),
            habit("run", "走る", { formedOn: "2026-12-31" }),
          ],
        },
      },
    ]);
    mockDiary({
      habits: [
        { key: "2026-12-30", componentId: "ab", value: { sns: answer(true), run: answer(true) } },
        { key: "2027-01-01", componentId: "ab", value: { sns: answer(false, "暇だった") } },
      ],
    });

    await renderReview();

    const active = within(section("習慣"));
    expect(active.getByRole("listitem", { name: "SNS を見ない" })).toHaveTextContent("1日目");
    // Home と同じく、設定した順に並ぶ。
    const names = active.getAllByRole("listitem").map((li) => li.getAttribute("aria-label"));
    expect(names.filter(Boolean)).toEqual(["SNS を見ない", "本を読む"]);
    expect(active.getByText("メモ 1件")).toBeInTheDocument();
    expect(active.getByText("次は本を開く")).toBeInTheDocument();
    expect(active.queryByText("走る")).not.toBeInTheDocument();
    const formed = within(section("身についた習慣"));
    expect(formed.getByRole("listitem", { name: "走る" })).toHaveTextContent("2026/12/31 に身についた");
    expect(screen.getByTestId("ai-prompt")).toHaveTextContent(
      "- 「寝る前 → SNS を見ない」: 通算OK 1日 / この期間 守った1日・破った1日・未回答2日 破ったきっかけ: 暇だった メモ: 次は本を開く",
    );
  });
});

describe("Review ページ（習慣状況）", () => {
  const habitComponent = {
    id: "h",
    config: {
      habits: [
        { id: "run", name: "ランニング", difficulty: "EASY" },
        { id: "read", name: "読書", difficulty: "NORMAL" },
      ],
    },
  };
  const checked = (key: string, value: Record<string, boolean>, componentId = "h"): Checked => ({
    key,
    componentId,
    value,
  });

  /** 習慣 1 件の行。 */
  const habitRow = (name: string) =>
    within(section("習慣状況")).getByText(name).closest("li")!;
  /** 習慣の日別ドットの状態（title）を日付順に。 */
  const dailyStates = (name: string) =>
    Array.from(habitRow(name).querySelectorAll("[title]")).map((el) => el.getAttribute("title"));

  it("習慣項目が無ければ習慣状況を表示しない", async () => {
    await renderReview();

    expect(screen.queryByText("習慣状況")).not.toBeInTheDocument();
  });

  it("通算の達成日数から残り日数を出す（期間外の達成も数える）", async () => {
    prisma.diaryComponent.findMany.mockResolvedValue([habitComponent]);
    mockDiary({ habits: [
      checked("2026-08-01", { run: true }),
      checked("2026-09-21", { run: true, read: true }),
      checked("2026-09-22", { run: false }),
    ] });

    await renderReview();

    expect(prisma.diaryComponent.findMany).toHaveBeenCalledWith({
      where: { userId: "user-1", type: { in: ["HABIT", "ABSTAIN"] } },
      orderBy: { order: "asc" },
    });
    expect(habitRow("ランニング")).toHaveTextContent("残り 19 / 21 日");
    expect(habitRow("読書")).toHaveTextContent("残り 65 / 66 日");
  });

  it("目標日数に届いたら「目標達成」を表示する", async () => {
    prisma.diaryComponent.findMany.mockResolvedValue([habitComponent]);
    mockDiary({
      habits: Array.from({ length: 21 }, (_, i) =>
        checked(`2026-08-${String(i + 1).padStart(2, "0")}`, { run: true }),
      ),
    });

    await renderReview();

    expect(habitRow("ランニング")).toHaveTextContent("目標達成");
    expect(habitRow("ランニング")).not.toHaveTextContent("残り");
  });

  it("目標日数を超えて達成しても「目標達成」のまま（残りはマイナスにならない）", async () => {
    prisma.diaryComponent.findMany.mockResolvedValue([habitComponent]);
    mockDiary({
      habits: Array.from({ length: 22 }, (_, i) =>
        checked(`2026-08-${String(i + 1).padStart(2, "0")}`, { run: true }),
      ),
    });

    await renderReview();

    expect(habitRow("ランニング")).toHaveTextContent("目標達成");
  });

  it("習慣項目が複数あっても、それぞれの項目のチェックだけを数える", async () => {
    prisma.diaryComponent.findMany.mockResolvedValue([
      habitComponent,
      { id: "h2", config: { habits: [{ id: "run", name: "筋トレ", difficulty: "EASY" }] } },
    ]);
    mockDiary({ habits: [
      checked("2026-09-21", { run: true }),
      checked("2026-09-22", { run: true }, "h2"),
      checked("2026-09-23", { run: true }, "h2"),
    ] });

    await renderReview();

    expect(habitRow("ランニング")).toHaveTextContent("残り 20 / 21 日");
    expect(habitRow("筋トレ")).toHaveTextContent("残り 19 / 21 日");
  });

  it("この期間の達成日数には期間外の達成を含めない", async () => {
    prisma.diaryComponent.findMany.mockResolvedValue([habitComponent]);
    mockDiary({ habits: [
      checked("2026-08-01", { run: true }),
      checked("2026-09-21", { run: true }),
    ] });

    await renderReview();

    expect(screen.getByTestId("ai-prompt")).toHaveTextContent(
      "ランニング: この期間 1日 / 目標まで残り19日（目標21日）",
    );
  });

  it("期間内の日ごとに 達成 / 未達成 / 未来 を表示する", async () => {
    prisma.diaryComponent.findMany.mockResolvedValue([habitComponent]);
    mockDiary({ habits: [
      checked("2026-09-21", { run: true }),
      checked("2026-09-24", { run: true }),
    ] });

    await renderReview();

    // 9/20(日)〜9/26(土)、今日は 9/24。
    expect(dailyStates("ランニング")).toEqual([
      "未達成",
      "達成",
      "未達成",
      "未達成",
      "達成",
      "未来",
      "未来",
    ]);
  });
});
