import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
const { answerHabitCheck } = vi.hoisted(() => ({
  answerHabitCheck: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/settings/actions", () => ({ answerHabitCheck }));

import { AbstainField } from "./AbstainField";
import type { AbstainItem, AbstainValue } from "@/lib/diary/types";

const items = [
  { id: "sns", name: "SNS を見ない", since: "2026-12-28" },
  { id: "snack", name: "間食しない", since: "2026-12-30" },
];
const renderField = (
  value: AbstainValue,
  list: AbstainItem[] = items,
  dateKey = "2026-12-30",
  progress = {},
) => {
  const onChange = vi.fn();
  render(
    <AbstainField
      dateKey={dateKey}
      progress={progress}
      items={list}
      value={value}
      onChange={onChange}
    />,
  );
  return onChange;
};
const button = (item: string, name: string) =>
  within(screen.getByRole("listitem", { name: item })).getByRole("button", { name });

describe("AbstainField", () => {
  it("まだ決めていなければ、設定への入口を出す", () => {
    renderField({}, []);

    expect(screen.getByRole("link")).toHaveAttribute("href", "/settings/diary");
  });

  it("やること・やらないことに分けて出し、無いほうは見出しも出さない", () => {
    renderField({}, [...items, { id: "run", kind: "do", name: "走る", since: "2026-12-30" }]);

    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "やること",
      "やらないこと",
    ]);
    expect(
      within(screen.getByRole("region", { name: "やること" })).getAllByRole("listitem"),
    ).toHaveLength(1);
  });

  it("OK の日数と、いつからの約束か、やり直しかを出す", () => {
    renderField({}, items, "2026-12-30", {
      sns: { count: 23, streak: 1, restarted: false, ask: false },
      snack: { count: 1, streak: 1, restarted: true, ask: false },
    });

    expect(screen.getByRole("listitem", { name: "SNS を見ない" })).toHaveTextContent(
      "23日目 (連続1日)2026/12/28 から",
    );
    expect(screen.getByRole("listitem", { name: "間食しない" })).toHaveTextContent(
      "1日目 (連続1日)2026/12/30 から・やり直し",
    );
  });

  it("66 日までの進捗をバーで出す", () => {
    renderField({}, items, "2026-12-30", {
      sns: { count: 33, streak: 1, restarted: false, ask: false },
      snack: { count: 70, streak: 1, restarted: false, ask: false },
    });

    const [sns, snack] = screen.getAllByRole("progressbar");
    expect(sns.firstElementChild).toHaveStyle({ width: "50%" });
    expect(snack.firstElementChild).toHaveStyle({ width: "100%" });
  });

  it("66 日続いた習慣には、身についたかを問う", async () => {
    renderField({}, items, "2026-12-30", {
      sns: { count: 66, streak: 1, restarted: false, ask: true },
    });

    fireEvent.click(screen.getByRole("button", { name: "はい" }));

    await waitFor(() => expect(answerHabitCheck).toHaveBeenCalledWith("sns", "formed"));
    expect(screen.getAllByText(/考えなくてもできる/)).toHaveLength(1);
  });

  it("身についた習慣は、答えた日を除いて出さない", () => {
    const formed = [{ ...items[0], formedOn: "2026-12-30" }, items[1]];
    renderField({}, formed, "2026-12-31");

    expect(screen.queryByText("SNS を見ない")).not.toBeInTheDocument();
  });

  it("答えを取り消して付け直しても、書いたメモと最初に答えた時刻を保つ", () => {
    const at = "2026-12-30T12:00:00.000Z";
    const onChange = vi.fn();
    const props = { dateKey: "2026-12-30", progress: {}, items, onChange };
    const { rerender } = render(
      <AbstainField
        {...props}
        value={{ sns: { name: "SNS を見ない", kept: true, trigger: "", note: "楽だった", at } }}
      />,
    );
    fireEvent.click(button("SNS を見ない", "OK"));
    rerender(<AbstainField {...props} value={{}} />);
    fireEvent.click(button("SNS を見ない", "NG"));

    expect(onChange).toHaveBeenLastCalledWith({
      sns: expect.objectContaining({ kept: false, note: "楽だった", at }),
    });
  });

  it("約束する前の日には出さない", () => {
    renderField({}, items, "2026-12-29");

    expect(screen.queryByRole("region", { name: "やること" })).not.toBeInTheDocument();

    expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual([
      "SNS を見ない",
    ]);
  });

  it("どの約束もまだ無い日は、その旨を出す", () => {
    renderField({}, items, "2026-12-01");

    expect(screen.getByText("この日はまだ約束がありません。")).toBeInTheDocument();
  });

  it("答えていないものは、守ったことにも破ったことにもしない", () => {
    renderField({});

    for (const b of screen.getAllByRole("button"))
      expect(b).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("答えると、その項目だけを名前つきで記録する", () => {
    const kept = { name: "SNS を見ない", kept: true, trigger: "" };
    const onChange = renderField({ sns: kept });

    fireEvent.click(button("間食しない", "NG"));

    expect(onChange).toHaveBeenCalledWith({
      sns: kept,
      snack: { kind: "dont", name: "間食しない", kept: false, trigger: "", at: expect.any(String) },
    });
  });

  it("同じ答えをもう一度押すと未回答に戻す", () => {
    const onChange = renderField({ sns: { name: "SNS を見ない", kept: true, trigger: "" } });

    fireEvent.click(button("SNS を見ない", "OK"));

    expect(onChange).toHaveBeenCalledWith({});
  });

  it("答えた習慣には、任意で振り返りメモを残せる", () => {
    const kept = { name: "SNS を見ない", kept: true, trigger: "" };
    const onChange = renderField({ sns: kept });

    expect(screen.queryByPlaceholderText("振り返りメモ")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "間食しない のメモを書く" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "SNS を見ない のメモを書く" }));
    fireEvent.change(screen.getByPlaceholderText("振り返りメモ"), {
      target: { value: "楽だった" },
    });

    expect(onChange).toHaveBeenCalledWith({ sns: { ...kept, note: "楽だった" } });
  });

  it("メモを空にすると、メモだけを消す", () => {
    const kept = { name: "SNS を見ない", kept: true, trigger: "" };
    const onChange = renderField({ sns: { ...kept, note: "楽" } });

    fireEvent.change(screen.getByPlaceholderText("振り返りメモ"), { target: { value: "" } });

    expect(onChange).toHaveBeenCalledWith({ sns: kept });
    expect(onChange.mock.calls[0][0].sns).not.toHaveProperty("note");
  });

  it("破ったときだけ、きっかけを書ける", () => {
    const broken = { name: "SNS を見ない", kept: false, trigger: "" };
    const onChange = renderField({
      sns: broken,
      snack: { name: "間食しない", kept: true, trigger: "" },
    });

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "寝る前に暇だった" } });

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ sns: { ...broken, trigger: "寝る前に暇だった" } }),
    );
  });
});
