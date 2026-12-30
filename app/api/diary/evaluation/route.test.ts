// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getCurrentUserId, evaluateDay } = vi.hoisted(() => ({
  getCurrentUserId: vi.fn(),
  evaluateDay: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getCurrentUserId }));
vi.mock("@/lib/ai/evaluate-day", () => ({ evaluateDay }));

import { POST } from "./route";

const post = (body: string) =>
  POST(new Request("http://localhost/api/diary/evaluation", { method: "POST", body }));

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUserId.mockResolvedValue("user-1");
  evaluateDay.mockResolvedValue({ ok: false, error: "x" });
});

describe("POST /api/diary/evaluation", () => {
  it("ログインしていなければ 401 で、評価しない", async () => {
    getCurrentUserId.mockResolvedValue(null);
    expect((await post('{"dateKey":"2026-09-24"}')).status).toBe(401);
    expect(evaluateDay).not.toHaveBeenCalled();
  });

  it.each(["", "null", "{}", '{"dateKey":"2026/09/24"}', '{"dateKey":"2026-13-01"}'])(
    "日付が不正（%s）なら 400 で、評価しない",
    async (body) => {
      expect((await post(body)).status).toBe(400);
      expect(evaluateDay).not.toHaveBeenCalled();
    },
  );

  it("ログイン中のユーザーのその日を評価し、結果を返す", async () => {
    const res = await post('{"dateKey":"2026-09-24"}');
    expect(evaluateDay).toHaveBeenCalledWith("user-1", "2026-09-24");
    expect(await res.json()).toEqual({ ok: false, error: "x" });
  });
});
