import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const { askClaude } = vi.hoisted(() => ({ askClaude: vi.fn() }));
vi.mock("@/lib/ai/reflection", () => ({ askClaude }));

import { AiReflectionButton } from "./AiReflectionButton";

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  askClaude.mockResolvedValue("copied");
});

afterEach(() => {
  vi.useRealTimers();
});

async function press() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button"));
  });
}

describe("AiReflectionButton", () => {
  it.each([
    ["copied", "プロンプトをコピーしました"],
    ["shortcut", "ショートカットで Claude に送ります"],
    ["failed", "コピーできませんでした"],
  ])("押すとプロンプトを Claude に渡し、結果（%s）を表示する", async (result, label) => {
    askClaude.mockResolvedValue(result);
    render(<AiReflectionButton prompt="振り返って" />);

    await press();

    expect(askClaude).toHaveBeenCalledWith("振り返って");
    expect(screen.getByRole("button")).toHaveTextContent(label);
  });

  it("2.5 秒後に元の表示に戻る", async () => {
    render(<AiReflectionButton prompt="振り返って" />);
    await press();

    act(() => {
      vi.advanceTimersByTime(2499);
    });
    expect(screen.getByRole("button")).toHaveTextContent("プロンプトをコピーしました");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole("button")).toHaveTextContent("AI振り返り");
  });

  it("buildPrompt があれば押した時点で組み立てる", async () => {
    const buildPrompt = vi.fn(() => "最新の入力");
    render(<AiReflectionButton prompt="古い" buildPrompt={buildPrompt} />);

    expect(buildPrompt).not.toHaveBeenCalled();
    await press();

    expect(askClaude).toHaveBeenCalledWith("最新の入力");
  });

  it.each([undefined, "  "])("プロンプトが空（%j）なら何もしない", async (prompt) => {
    render(<AiReflectionButton prompt={prompt} />);

    await press();

    expect(askClaude).not.toHaveBeenCalled();
    expect(screen.getByRole("button")).toHaveTextContent("AI振り返り");
  });
});
