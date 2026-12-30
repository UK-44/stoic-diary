import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { Goals } from "@/lib/ai/reflection";
import type { DayData, DayEvaluation, DiaryHomeData } from "@/lib/diary/types";

const { search, saveDiaryEntry, refresh } = vi.hoisted(() => ({
  search: { current: "" },
  refresh: vi.fn(),
  saveDiaryEntry: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search.current),
  useRouter: () => ({ refresh }),
}));
vi.mock("@/lib/diary/actions", () => ({ saveDiaryEntry }));
vi.mock("@/lib/settings/actions", () => ({}));
vi.mock("@/components/diary/fields/RichTextEditor", () => import("@/test/RichTextEditorStub"));

import { DiaryHome } from "./DiaryHome";
import { editDay, flushSaves, getState, receive, resetDiaryStore } from "./diary-store";

const day = (text: string, evaluation: DayEvaluation | null = null): DayData => ({
  values: { c1: text },
  evaluation,
});
const evaluation = (overrides: Partial<DayEvaluation> = {}): DayEvaluation => ({
  score: 4,
  headline: "崩れかけて、戻した日。",
  review: "講評の本文",
  nextAction: "21時に充電器を居間へ置く",
  evaluatedAt: "2026-09-24T12:00:00.000Z",
  stale: false,
  ...overrides,
});
const payload = (overrides: Partial<DiaryHomeData> = {}): DiaryHomeData => ({
  userId: "user-1",
  loadedAt: 100,
  today: "2026-09-24",
  components: [{ componentId: "c1", key: "memo", name: "メモ", type: "RICH_TEXT", config: {} }],
  entryDates: ["2026-09-21", "2026-09-24"],
  habitChecks: {},
  habitAnswers: {},
  days: {
    "2026-09-21": day("月曜"),
    "2026-09-22": null,
    "2026-09-24": day("木曜"),
  },
  ...overrides,
});

const fetchMock = vi.fn();
const respond = (data: DiaryHomeData) =>
  fetchMock.mockResolvedValue({ ok: true, redirected: false, json: async () => data });

const goals = { aspiration: "静かな人", longTermGoal: "完走", longTermGoalDate: "2027-03-01" };
const element = (initial = payload(), g: Goals = goals) => <DiaryHome initial={initial} goals={g} />;
async function renderHome(d = "", initial = payload()) {
  search.current = d && `d=${d}`;
  const view = render(element(initial));
  await act(async () => {});
  const go = async (next: string) => {
    search.current = `d=${next}`;
    view.rerender(element(initial));
    await act(async () => {});
  };
  return { ...view, go };
}
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  resetDiaryStore();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReturnValue(new Promise(() => {}));
  saveDiaryEntry.mockResolvedValue({ ok: true, savedAt: 200 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("DiaryHome（目指す姿と長期目標）", () => {
  it("目指す姿 → 長期目標 → 日記の順に並び、対象日は長期目標にだけ付く", async () => {
    await renderHome();

    const text = document.body.textContent!;
    const order = ["目指す姿", "長期目標", "メモ"].map((t) => text.indexOf(t));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order).not.toContain(-1);
    expect(screen.getByText("目指す姿").parentElement).not.toHaveTextContent("2027-03-01");
    expect(screen.getByText("〜 2027-03-01")).toBeInTheDocument();
  });

  it("長期目標が無ければ、目指す姿だけを出す", async () => {
    render(element(payload(), { ...goals, longTermGoal: null, longTermGoalDate: null }));
    await act(async () => {});

    expect(screen.getByText("静かな人")).toBeInTheDocument();
    expect(screen.queryByText("長期目標")).not.toBeInTheDocument();
  });
});

describe("DiaryHome（表示と日付の切り替え）", () => {
  it("?d= が無ければ今日を、長期目標つきで表示する", async () => {
    await renderHome();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("9月24日 (木)");
    expect(screen.getByDisplayValue("木曜")).toBeInTheDocument();
    expect(screen.getByText("完走")).toBeInTheDocument();
    expect(screen.getByText("〜 2027-03-01")).toBeInTheDocument();
  });

  it("読み込み済みの日は、通信の完了を待たずに切り替わる", async () => {
    const { go } = await renderHome(); // fetch は完了しない

    await go("2026-09-21");
    expect(screen.getByDisplayValue("月曜")).toBeInTheDocument();
    await go("2026-09-22");
    expect(screen.getByText("この日の日記はまだありません。")).toBeInTheDocument();
  });

  it("日付を押すと URL だけを書き換える", async () => {
    await renderHome();

    fireEvent.click(screen.getByRole("link", { name: /21/ }));

    expect(window.location.search).toBe("?d=2026-09-21");
  });

  it("未読み込みの日は骨組みを出し、届いたら表示する", async () => {
    let resolve!: (r: unknown) => void;
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    const { container } = await renderHome("2026-08-05");
    expect(container.querySelector("[aria-busy]")).toBeInTheDocument();

    const data = payload({ loadedAt: 150, days: { "2026-08-05": day("8月") } });
    await act(async () => resolve({ ok: true, redirected: false, json: async () => data }));

    expect(screen.getByDisplayValue("8月")).toBeInTheDocument();
  });

  it("取得に失敗したら再読み込みできる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("offline"));
    await renderHome("2026-08-05");
    expect(screen.getByText("日記を読み込めませんでした。")).toBeInTheDocument();

    respond(payload({ loadedAt: 150, days: { "2026-08-05": day("8月") } }));
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    await act(async () => {});

    expect(screen.getByDisplayValue("8月")).toBeInTheDocument();
  });
});

describe("DiaryHome（編集とサーバーデータの突き合わせ）", () => {
  const type = (from: string, to: string) =>
    fireEvent.change(screen.getByDisplayValue(from), { target: { value: to } });

  it("保存を待たずに日付を切り替えても、入力は残り、保存もされる", async () => {
    const { go } = await renderHome();

    type("木曜", "編集");
    await go("2026-09-21");
    await go("2026-09-24");
    expect(screen.getByDisplayValue("編集")).toBeInTheDocument();

    await wait(800);
    expect(saveDiaryEntry).toHaveBeenCalledWith({
      dateKey: "2026-09-24",
      values: [{ componentId: "c1", value: "編集" }],
    });
  });

  it("未保存の編集は、後から届いたサーバーデータで上書きしない", async () => {
    await renderHome();

    type("木曜", "編集");
    act(() => receive(payload({ loadedAt: 999 })));

    expect(screen.getByDisplayValue("編集")).toBeInTheDocument();
  });

  it("保存より前に読まれた古いデータでは巻き戻らない", async () => {
    await renderHome();

    type("木曜", "編集");
    await wait(800); // savedAt = 200
    act(() => receive(payload({ loadedAt: 199 })));

    expect(screen.getByDisplayValue("編集")).toBeInTheDocument();
  });

  it("保存後に同じ内容が届いても、入力中の欄を作り直さない", async () => {
    await renderHome();
    type("木曜", "編集");
    await wait(800);
    const field = screen.getByDisplayValue("編集");

    act(() => receive(payload({ loadedAt: 300, days: { "2026-09-24": day("編集") } })));

    expect(screen.getByDisplayValue("編集")).toBe(field);
  });

  it("別端末での編集が届いたら表示に反映する", async () => {
    await renderHome();

    act(() => receive(payload({ loadedAt: 300, days: { "2026-09-24": day("別端末") } })));

    expect(screen.getByDisplayValue("別端末")).toBeInTheDocument();
  });

  it("別のユーザーのデータが届いたら、前のユーザーの日記を残さない", async () => {
    await renderHome();

    act(() => receive(payload({ userId: "user-2", loadedAt: 50, days: {} })));

    expect(getState().days).toEqual({});
  });

  it("日記を書き始めた日には記入済みの印が付く", async () => {
    await renderHome("2026-09-22");
    const link = screen.getByRole("link", { name: /22/ });
    expect(link).not.toHaveAttribute("data-has-entry");

    fireEvent.click(screen.getByRole("button", { name: "日記を書く" }));
    await act(async () => {});

    expect(link).toHaveAttribute("data-has-entry");
  });
});

describe("diary-store（自動保存）", () => {
  it("保存に失敗した変更は、次の保存でまとめて送り直す", async () => {
    saveDiaryEntry.mockRejectedValueOnce(new Error("offline"));
    editDay("2026-09-24", { values: { c1: "A" } }, { immediate: true });
    await wait(0);
    expect(getState().status["2026-09-24"]).toBe("error");

    editDay("2026-09-24", { values: { c2: "B" } }, { immediate: true });
    await wait(0);

    expect(saveDiaryEntry.mock.calls[1][0].values).toEqual([
      { componentId: "c1", value: "A" },
      { componentId: "c2", value: "B" },
    ]);
    expect(getState().status["2026-09-24"]).toBe("saved");
  });

  it("保存中の変更は、完了を待ってから最新の内容を送る", async () => {
    let resolve!: (r: unknown) => void;
    saveDiaryEntry.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    editDay("2026-09-24", { values: { c1: "A" } }, { immediate: true });
    editDay("2026-09-24", { values: { c1: "B" } });
    await wait(800);
    expect(saveDiaryEntry).toHaveBeenCalledTimes(1);

    resolve({ ok: true, savedAt: 200 });
    await wait(0);

    expect(saveDiaryEntry).toHaveBeenCalledTimes(2);
    expect(saveDiaryEntry.mock.calls[1][0].values).toEqual([{ componentId: "c1", value: "B" }]);
  });

  it("アプリを裏に回すときは、待機中の変更をすぐ保存する", () => {
    editDay("2026-09-24", { values: { c1: "A" } });

    flushSaves();

    expect(saveDiaryEntry).toHaveBeenCalledWith({
      dateKey: "2026-09-24",
      values: [{ componentId: "c1", value: "A" }],
    });
  });
});

describe("DiaryHome（AI 評価）", () => {
  const card = () => screen.queryByRole("region", { name: "AI評価" });
  const button = () => screen.getByRole("button", { name: /AI評価|評価しています/ });
  /** 評価の API の応答を、あとから返せるようにする（日記の取得は完了しない）。 */
  function holdEvaluation() {
    let resolve!: (body: unknown) => void;
    fetchMock.mockImplementation((url: string) =>
      url === "/api/diary/evaluation"
        ? new Promise((r) => (resolve = (body) => r({ json: async () => body })))
        : new Promise(() => {}),
    );
    return (body: unknown) => act(async () => resolve(body));
  }
  const evaluated = (o: Partial<DayEvaluation> = {}) => ({
    ok: true,
    evaluation: evaluation(o),
    savedAt: 300,
  });
  const press = () => act(async () => void fireEvent.click(button()));
  const requests = () => fetchMock.mock.calls.filter(([url]) => url === "/api/diary/evaluation");

  beforeEach(() => void vi.stubGlobal("scrollTo", vi.fn()));

  it("評価は目指す姿より上に出し、講評は押すと開く", async () => {
    await renderHome("", payload({ days: { "2026-09-24": day("木曜", evaluation()) } }));

    expect(card()).toHaveTextContent("4良い");
    expect(card()).toHaveTextContent("21時に充電器を居間へ置く");
    const text = document.body.textContent!;
    expect(text.indexOf("崩れかけて")).toBeLessThan(text.indexOf("目指す姿"));

    expect(screen.queryByText("講評の本文")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "講評を読む" }));
    expect(screen.getByText("講評の本文")).toBeInTheDocument();
  });

  it("点を付けない日は、点を出さず、講評を最初から開いておく", async () => {
    const days = { "2026-09-24": day("木曜", evaluation({ score: null })) };
    await renderHome("", payload({ days }));

    expect(card()).not.toHaveTextContent(/[1-5](流された|甘い|及第|良い|最高傑作)/);
    expect(screen.getByText("講評の本文")).toBeInTheDocument();
  });

  it("評価していない日には出さない", async () => {
    await renderHome();
    expect(card()).not.toBeInTheDocument();
  });

  it("押すと、待機中の入力を保存してから評価し、講評を開いて一番上へ戻る", async () => {
    const respondWith = holdEvaluation();
    await renderHome();
    fireEvent.change(screen.getByDisplayValue("木曜"), { target: { value: "編集" } });

    await press();
    expect(saveDiaryEntry).toHaveBeenCalledTimes(1);
    expect(saveDiaryEntry.mock.invocationCallOrder[0]).toBeLessThan(
      fetchMock.mock.invocationCallOrder[fetchMock.mock.calls.indexOf(requests()[0])],
    );
    expect(JSON.parse(requests()[0][1].body)).toEqual({ dateKey: "2026-09-24" });
    expect(button()).toBeDisabled();
    expect(button()).toHaveTextContent("評価しています…");

    await respondWith(evaluated());
    expect(screen.getByText("講評の本文")).toBeInTheDocument();
    expect(screen.queryByText("評価のあとに変更あり")).not.toBeInTheDocument();
    expect(window.scrollTo).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("途中の保存が終わるのを待ってから評価する", async () => {
    holdEvaluation();
    let finish!: (r: unknown) => void;
    saveDiaryEntry.mockReturnValueOnce(new Promise((r) => (finish = r)));
    await renderHome();
    fireEvent.change(screen.getByDisplayValue("木曜"), { target: { value: "A" } });
    await wait(800);
    fireEvent.change(screen.getByDisplayValue("A"), { target: { value: "B" } });

    await press();
    expect(requests()).toHaveLength(0);

    await act(async () => finish({ ok: true, savedAt: 200 }));
    expect(saveDiaryEntry.mock.calls[1][0].values).toEqual([{ componentId: "c1", value: "B" }]);
    expect(requests()).toHaveLength(1);
  });

  it("保存できなければ評価しない", async () => {
    holdEvaluation();
    saveDiaryEntry.mockResolvedValue({ ok: false, error: "x" });
    await renderHome();
    fireEvent.change(screen.getByDisplayValue("木曜"), { target: { value: "編集" } });

    await press();

    expect(requests()).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent("日記を保存できなかった");
  });

  it("失敗したら理由を出し、前の評価を残す", async () => {
    const respondWith = holdEvaluation();
    await renderHome("", payload({ days: { "2026-09-24": day("木曜", evaluation()) } }));

    await press();
    await respondWith({ ok: false, error: "今月の上限に届きました" });

    expect(screen.getByRole("alert")).toHaveTextContent("今月の上限に届きました");
    expect(card()).toHaveTextContent("崩れかけて");
    expect(button()).toBeEnabled();
  });

  it("評価したあとに書き直すと「変更あり」を出す", async () => {
    await renderHome("", payload({ days: { "2026-09-24": day("木曜", evaluation()) } }));

    fireEvent.change(screen.getByDisplayValue("木曜"), { target: { value: "編集" } });

    expect(card()).toHaveTextContent("評価のあとに変更あり");
  });

  it("評価を待つ間に書き直した分は、評価に入っていないと分かる", async () => {
    const respondWith = holdEvaluation();
    await renderHome();
    await press();

    fireEvent.change(screen.getByDisplayValue("木曜"), { target: { value: "編集" } });
    await respondWith(evaluated());

    expect(card()).toHaveTextContent("評価のあとに変更あり");
    expect(screen.getByDisplayValue("編集")).toBeInTheDocument();
  });

  it("待つ間に別の日へ移ったら、その画面は動かさない", async () => {
    const respondWith = holdEvaluation();
    const { go } = await renderHome();
    await press();

    await go("2026-09-21");
    await respondWith(evaluated());
    expect(window.scrollTo).not.toHaveBeenCalled();
    expect(card()).not.toBeInTheDocument();

    await go("2026-09-24");
    expect(card()).toHaveTextContent("崩れかけて");
  });

  it("別端末で評価が付いても、入力中の欄を作り直さない", async () => {
    await renderHome();
    const field = screen.getByDisplayValue("木曜");

    act(() =>
      receive(payload({ loadedAt: 300, days: { "2026-09-24": day("木曜", evaluation()) } })),
    );

    expect(card()).toBeInTheDocument();
    expect(screen.getByDisplayValue("木曜")).toBe(field);
  });
});
