import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ReflectionAnswer } from "./ReflectionAnswer";

describe("ReflectionAnswer", () => {
  it("見出し・箇条書き・段落に分け、markdown の記号は表示しない", () => {
    const { container } = render(
      <ReflectionAnswer text={"### 1. 現実\n**このままでは届かない。**\n\n- 逃げている\n* 先延ばし\n---\n### 2. パターン"} />,
    );

    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["1. 現実", "2. パターン"]);
    expect(screen.getByText("このままでは届かない。")).toBeInTheDocument();
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["逃げている", "先延ばし"]);
    expect(container.textContent).not.toMatch(/[#*]|---/);
  });

  it("HTML はそのままの文字として表示する", () => {
    const { container } = render(<ReflectionAnswer text={'<img src=x onerror="alert(1)">'} />);

    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe('<img src=x onerror="alert(1)">');
  });
});
