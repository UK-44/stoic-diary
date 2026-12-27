import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { useSearchParams } = vi.hoisted(() => ({ useSearchParams: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams }));

import { ReflectionResult } from "./ReflectionResult";

const show = (params: Record<string, string>) => {
  useSearchParams.mockReturnValue(new URLSearchParams(params));
  render(<ReflectionResult />);
};

describe("ReflectionResult", () => {
  it("ショートカットから戻った回答を表示する", () => {
    show({ result: "### 1. 現実\n甘い。" });
    expect(screen.getByText("甘い。")).toBeInTheDocument();
  });

  it("失敗したらショートカットのエラー内容を表示する", () => {
    show({ errorMessage: "上限に達しました" });
    expect(screen.getByText(/上限に達しました/)).toBeInTheDocument();
  });

  it("回答が無ければ、受け取れなかったことを表示する", () => {
    show({ result: " " });
    expect(screen.getByText("回答を受け取れませんでした。")).toBeInTheDocument();
  });
});
