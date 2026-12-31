import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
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

const toggle = (item: string) => fireEvent.click(button(item, `${item} の詳細`));

describe("AbstainField", () => {
  it("まだ決めていなければ、設定への入口を出す", () => {
    renderField({}, []);

    expect(screen.getByRole("link")).toHaveAttribute("href", "/settings/diary");
  });

  it("設定した順に並べ、未回答には「いつ」を、答えたものは答えと日数だけを出す", () => {
    const run = { id: "run", name: "走る", cue: "朝起きたら", since: "2026-12-30" };
    renderField({ run: { name: "走る", kept: true, trigger: "" } }, [
      run,
      { ...items[0], cue: "寝る前" },
    ]);

    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent(/^OK走る0日目$/);
    expect(within(first).queryByRole("button", { name: "OK" })).not.toBeInTheDocument();
    expect(second).toHaveTextContent(/^寝る前SNS を見ないOKNG$/);
  });

  it("行を押すと、連続日数・いつからの約束か・やり直しかを出す", () => {
    renderField({}, items, "2026-12-30", {
      sns: { count: 23, streak: 1, restarted: false, ask: false },
      snack: { count: 1, streak: 1, restarted: true, ask: false },
    });
    expect(screen.queryByText(/連続/)).not.toBeInTheDocument();

    toggle("SNS を見ない");
    toggle("間食しない");

    expect(screen.getByText("23日目 (連続1日)・2026/12/28 から")).toBeInTheDocument();
    expect(screen.getByText("1日目 (連続1日)・2026/12/30 から・やり直し")).toBeInTheDocument();
  });

  it("66 日までの進捗を行の背景で出す", () => {
    renderField({}, items, "2026-12-30", {
      sns: { count: 33, streak: 1, restarted: false, ask: false },
      snack: { count: 70, streak: 1, restarted: false, ask: false },
    });

    const [sns, snack] = screen.getAllByRole("progressbar");
    expect(sns).toHaveStyle({ width: "50%" });
    expect(snack).toHaveStyle({ width: "100%" });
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
    toggle("SNS を見ない");
    fireEvent.click(button("SNS を見ない", "OK"));
    rerender(<AbstainField {...props} value={{}} />);
    fireEvent.click(button("SNS を見ない", "NG"));

    expect(onChange).toHaveBeenLastCalledWith({
      sns: expect.objectContaining({ kept: false, note: "楽だった", at }),
    });
  });

  it("約束する前の日には出さない", () => {
    renderField({}, items, "2026-12-29");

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

    for (const b of screen.getAllByRole("button", { name: /^(OK|NG)$/ }))
      expect(b).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("答えると、その項目だけを名前つきで記録する", () => {
    const kept = { name: "SNS を見ない", kept: true, trigger: "" };
    const onChange = renderField({ sns: kept });

    fireEvent.click(button("間食しない", "NG"));

    expect(onChange).toHaveBeenCalledWith({
      sns: kept,
      snack: { name: "間食しない", kept: false, trigger: "", at: expect.any(String) },
    });
  });

  it("答えるとその習慣だけが開いてメモを書け、答えを取り消すと閉じる", () => {
    function Field() {
      const [value, setValue] = useState<AbstainValue>({});
      return (
        <AbstainField
          dateKey="2026-12-30"
          progress={{}}
          items={items}
          value={value}
          onChange={setValue}
        />
      );
    }
    render(<Field />);
    const opened = () =>
      screen
        .getAllByRole("button", { name: /の詳細$/, expanded: true })
        .map((b) => b.getAttribute("aria-label"));

    fireEvent.click(button("SNS を見ない", "OK"));
    expect(opened()).toEqual(["SNS を見ない の詳細"]);
    expect(screen.getByPlaceholderText("振り返りメモ")).toBeInTheDocument();

    fireEvent.click(button("間食しない", "NG"));
    expect(opened()).toEqual(["間食しない の詳細"]);

    fireEvent.click(button("間食しない", "OK"));
    expect(opened()).toEqual(["間食しない の詳細"]);

    fireEvent.click(button("間食しない", "OK"));
    expect(screen.queryByPlaceholderText("振り返りメモ")).not.toBeInTheDocument();
  });

  it("同じ答えをもう一度押すと未回答に戻す", () => {
    const onChange = renderField({ sns: { name: "SNS を見ない", kept: true, trigger: "" } });

    toggle("SNS を見ない");
    fireEvent.click(button("SNS を見ない", "OK"));

    expect(onChange).toHaveBeenCalledWith({});
  });

  it("答えた習慣には、任意で振り返りメモを残せる", () => {
    const kept = { name: "SNS を見ない", kept: true, trigger: "" };
    const onChange = renderField({ sns: kept });

    expect(screen.queryByPlaceholderText("振り返りメモ")).not.toBeInTheDocument();
    toggle("SNS を見ない");
    toggle("間食しない"); // 未回答のうちはメモを出さない
    fireEvent.change(screen.getByPlaceholderText("振り返りメモ"), {
      target: { value: "楽だった" },
    });

    expect(onChange).toHaveBeenCalledWith({ sns: { ...kept, note: "楽だった" } });
  });

  it("メモを空にすると、メモだけを消す", () => {
    const kept = { name: "SNS を見ない", kept: true, trigger: "" };
    const onChange = renderField({ sns: { ...kept, note: "楽" } });

    expect(screen.getByRole("img", { name: "メモあり" })).toBeInTheDocument();
    toggle("SNS を見ない");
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
