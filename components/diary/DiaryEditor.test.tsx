import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ResolvedComponent, ResolvedForm } from "@/lib/diary/types";

const { saveDiaryEntry, refresh } = vi.hoisted(() => ({ saveDiaryEntry: vi.fn(), refresh: vi.fn() }));

vi.mock("@/lib/diary/actions", () => ({ saveDiaryEntry }));
vi.mock("@/lib/settings/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/diary/fields/RichTextEditor", () => import("@/test/RichTextEditorStub"));

import { DiaryEditor } from "./DiaryEditor";
import { resetDiaryStore } from "./diary-store";

const component = (overrides: Partial<ResolvedComponent>): ResolvedComponent => ({
  componentId: "c",
  key: "c",
  name: "項目",
  type: "RICH_TEXT",
  config: {},
  message: null,
  value: null,
  habit: null,
  progress: null,
  ...overrides,
});

const form: ResolvedForm = {
  components: [
    component({ componentId: "goal", name: "今日の目標", value: "<p>10km 走る</p>" }),
    component({
      componentId: "msg",
      name: "マイメッセージ",
      type: "FIXED_MESSAGE",
      message: "<p>Keep simple.</p>",
    }),
    component({ componentId: "todo", name: "やること", type: "CHECKBOX_LIST", value: null }),
    // 旧形式（文字列配列）の値は表示時に HTML へ変換される。
    component({ componentId: "memo", name: "メモ", value: ["旧メモ"] as unknown as string }),
  ],
};

const renderEditor = (props: Partial<Parameters<typeof DiaryEditor>[0]> = {}) =>
  render(
    <DiaryEditor
      dateKey="2026-09-24"
      form={form}
      existing
      {...props}
    />,
  );

/** 自動保存のデバウンスを進め、保存完了まで待つ。 */
const flushAutosave = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(800);
  });

const type = (to: string, from = "<p>10km 走る</p>") =>
  fireEvent.change(screen.getByDisplayValue(from), { target: { value: to } });
/** 最後に保存した値。 */
const saved = () =>
  saveDiaryEntry.mock.lastCall![0].values.map((v: { value: unknown }) => v.value);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  resetDiaryStore();
  saveDiaryEntry.mockResolvedValue({ ok: true, savedAt: 1 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("DiaryEditor（未記入の日）", () => {
  it("「日記を書く」を表示し、フォームは出さない", () => {
    renderEditor({ existing: false });

    expect(screen.getByText("この日の日記はまだありません。")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AI評価" })).not.toBeInTheDocument();
  });

  it("「日記を書く」を押すとフォームを開き、すぐに空のエントリを保存する", async () => {
    renderEditor({ existing: false });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "日記を書く" }));
    });

    expect(screen.getByRole("region", { name: "今日の目標" })).toBeInTheDocument();
    expect(saveDiaryEntry).toHaveBeenCalledTimes(1);
    expect(saveDiaryEntry).toHaveBeenCalledWith(
      expect.objectContaining({ dateKey: "2026-09-24", values: [] }),
    );
  });
});

describe("DiaryEditor（記入済みの日）", () => {
  it("項目を並び順どおりに表示する", () => {
    renderEditor();

    const sections = screen.getAllByRole("region").map((s) => s.getAttribute("aria-label"));
    expect(sections).toEqual(["今日の目標", "マイメッセージ", "やること", "メモ"]);
  });

  it("座右の銘には見出しを出さず、メモと自由に追加した項目には出す", () => {
    renderEditor({
      form: {
        ...form,
        components: [
          component({
            componentId: "motto",
            key: "motto",
            name: "座右の銘",
            type: "FIXED_MESSAGE",
            message: "<p>Keep simple.</p>",
          }),
          component({ componentId: "memo", key: "memo", name: "メモ", type: "RICH_TEXT" }),
          component({ componentId: "c1", key: "c1", name: "独自の項目", type: "RICH_TEXT" }),
        ],
      },
    });

    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["メモ", "独自の項目"]);
    expect(screen.getByRole("region", { name: "座右の銘" })).toBeInTheDocument();
    expect(screen.getByLabelText("今日を振り返る")).toBeInTheDocument();
  });

  it("既存の値と、旧形式を変換した値を入力欄に表示する", () => {
    renderEditor();

    expect(screen.getByDisplayValue("<p>10km 走る</p>")).toBeInTheDocument();
    expect(screen.getByDisplayValue("<ul><li><p>旧メモ</p></li></ul>")).toBeInTheDocument();
  });

  it("開いただけでは保存しない", async () => {
    renderEditor();

    await flushAutosave();

    expect(saveDiaryEntry).not.toHaveBeenCalled();
  });

  it("最後の変更から 800ms 後に 1 回だけ自動保存する", async () => {
    renderEditor();

    type("<p>5km</p>");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    type("<p>3km</p>", "<p>5km</p>");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(799);
    });
    expect(saveDiaryEntry).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(saveDiaryEntry).toHaveBeenCalledTimes(1);
    expect(saved()).toEqual(["<p>3km</p>"]);
  });

  it("変更した項目だけを保存する", async () => {
    renderEditor();

    fireEvent.change(screen.getByDisplayValue("<p>10km 走る</p>"), {
      target: { value: "<p>5km</p>" },
    });
    await flushAutosave();

    expect(saveDiaryEntry).toHaveBeenCalledWith({
      dateKey: "2026-09-24",
      values: [{ componentId: "goal", value: "<p>5km</p>" }],
    });
  });

  it("自動保存を待たずに画面を離れても、入力は保存される", async () => {
    const { unmount } = renderEditor();

    type("<p>5km</p>");
    unmount();
    await flushAutosave();

    expect(saved()).toEqual(["<p>5km</p>"]);
  });

  it("保存中は「保存中…」、完了したら「保存済み」を表示する", async () => {
    let resolve!: (r: { ok: true; savedAt: number }) => void;
    saveDiaryEntry.mockReturnValue(new Promise((r) => (resolve = r)));
    renderEditor();

    type("<p>5km</p>");
    await flushAutosave();
    expect(screen.getByText("保存中…")).toBeInTheDocument();

    await act(async () => resolve({ ok: true, savedAt: 1 }));
    expect(screen.getByText("保存済み")).toBeInTheDocument();
  });

  it("保存に失敗したら「保存に失敗しました」を表示する", async () => {
    saveDiaryEntry.mockResolvedValue({ ok: false, error: "保存に失敗しました" });
    renderEditor();

    type("<p>5km</p>");
    await flushAutosave();

    expect(screen.getByText("保存に失敗しました")).toBeInTheDocument();
  });

  it("何も書いていない日は AI 評価を押せない", () => {
    renderEditor({ form: { components: [component({ componentId: "memo", value: "<p></p>" })] } });
    expect(screen.getByRole("button", { name: "AI評価" })).toBeDisabled();
    expect(screen.getByText("習慣かメモを書くと評価できます。")).toBeInTheDocument();
  });

  it("書いてあれば AI 評価を押せる", () => {
    renderEditor();
    expect(screen.getByRole("button", { name: "AI評価" })).toBeEnabled();
  });
});
