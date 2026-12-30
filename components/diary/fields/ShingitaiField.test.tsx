import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/components/diary/fields/RichTextEditor", () => import("@/test/RichTextEditorStub"));

import { ShingitaiField } from "./ShingitaiField";
import type { ShingitaiValue } from "@/lib/diary/types";

const value: ShingitaiValue = {
  mind: { todos: [], reflection: "" },
  skill: { todos: [{ text: "設計を終える", checked: false }], reflection: "<p>守れた</p>" },
  body: { todos: [], reflection: "" },
};
const renderField = () => {
  const onChange = vi.fn();
  render(<ShingitaiField details={{ mind: "<p>大きな心</p>" }} value={value} onChange={onChange} />);
  return onChange;
};
const part = (name: string) => within(screen.getByRole("region", { name }));

describe("ShingitaiField", () => {
  it("心・技・体の順に振り返りの問いを出し、以前書いた「やること」はある所にだけ出す", () => {
    renderField();

    expect(screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"))).toEqual([
      "心",
      "技",
      "体",
    ]);
    expect(part("心").getByLabelText("動じずにいられたか？")).toBeInTheDocument();
    expect(part("技").getByLabelText("自分との約束を守れたか？")).toHaveValue("<p>守れた</p>");
    expect(part("体").getByLabelText("もう一歩、踏ん張れたか？")).toBeInTheDocument();
    expect(part("技").getByDisplayValue("設計を終える")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.queryByPlaceholderText(/追加/)).not.toBeInTheDocument();
  });

  it("詳細は設定されているものだけ、読み取り専用で出す", () => {
    renderField();

    expect(part("心").getByTestId("rich-text-readonly")).toHaveTextContent("大きな心");
    expect(part("技").queryByTestId("rich-text-readonly")).not.toBeInTheDocument();
  });

  it("変更した所だけを更新し、ほかの値は残す", () => {
    const onChange = renderField();

    fireEvent.click(part("技").getByRole("checkbox"));
    expect(onChange).toHaveBeenLastCalledWith({
      ...value,
      skill: { ...value.skill, todos: [{ text: "設計を終える", checked: true }] },
    });

    fireEvent.change(part("体").getByLabelText("もう一歩、踏ん張れたか？"), {
      target: { value: "<p>踏ん張れた</p>" },
    });
    expect(onChange).toHaveBeenLastCalledWith({
      ...value,
      body: { todos: [], reflection: "<p>踏ん張れた</p>" },
    });
  });
});
