import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { AbstainField } from "./AbstainField";
import type { AbstainItem, AbstainValue } from "@/lib/diary/types";

const items = [
  { id: "sns", name: "SNS を見ない", since: "2026-12-28" },
  { id: "snack", name: "間食しない", since: "2026-12-30" },
];
const renderField = (value: AbstainValue, list: AbstainItem[] = items, dateKey = "2026-12-30", restart: string | null = null) => {
  const onChange = vi.fn();
  render(<AbstainField dateKey={dateKey} restart={restart} items={list} value={value} onChange={onChange} />);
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

    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["やること", "やらないこと"]);
    expect(
      within(screen.getByRole("region", { name: "やること" })).getAllByRole("listitem"),
    ).toHaveLength(1);
  });

  it("いつからの約束で、その日が何日目かを出す", () => {
    renderField({});

    expect(screen.getByText("2026/12/28 から・3日目")).toBeInTheDocument();
    expect(screen.getByText("2026/12/30 から・1日目")).toBeInTheDocument();
  });

  it("日数が戻ったら、約束した日は残したまま、やり直した日から数える", () => {
    renderField({}, items, "2027-01-04", "2027-01-03");

    expect(screen.getByText("2026/12/28 から・やり直し 2日目")).toBeInTheDocument();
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

    for (const b of screen.getAllByRole("button")) expect(b).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("答えると、その項目だけを名前つきで記録する", () => {
    const kept = { name: "SNS を見ない", kept: true, trigger: "" };
    const onChange = renderField({ sns: kept });

    fireEvent.click(button("間食しない", "NG"));

    expect(onChange).toHaveBeenCalledWith({
      sns: kept,
      snack: { kind: "dont", name: "間食しない", kept: false, trigger: "" },
    });
  });

  it("同じ答えをもう一度押すと未回答に戻す", () => {
    const onChange = renderField({ sns: { name: "SNS を見ない", kept: true, trigger: "" } });

    fireEvent.click(button("SNS を見ない", "OK"));

    expect(onChange).toHaveBeenCalledWith({});
  });

  it("破ったときだけ、きっかけを書ける", () => {
    const broken = { name: "SNS を見ない", kept: false, trigger: "" };
    const onChange = renderField({ sns: broken, snack: { name: "間食しない", kept: true, trigger: "" } });

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "寝る前に暇だった" } });

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ sns: { ...broken, trigger: "寝る前に暇だった" } }),
    );
  });
});
