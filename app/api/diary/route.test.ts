// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getCurrentUserId, loadDiaryHome } = vi.hoisted(() => ({
  getCurrentUserId: vi.fn(),
  loadDiaryHome: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getCurrentUserId }));
vi.mock("@/lib/diary/home-data", () => ({ loadDiaryHome }));

import { GET } from "./route";

const get = (query: string) => GET(new Request(`http://localhost/api/diary${query}`));

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUserId.mockResolvedValue("user-1");
  loadDiaryHome.mockResolvedValue({ days: {} });
});

describe("GET /api/diary", () => {
  it("未ログインなら 401 を返し、データを読まない", async () => {
    getCurrentUserId.mockResolvedValue(null);

    expect((await get("?d=2026-09-24")).status).toBe(401);
    expect(loadDiaryHome).not.toHaveBeenCalled();
  });

  it.each(["", "?d=yesterday", "?d=2026-13-45"])("不正な日付（%s）は 400", async (query) => {
    expect((await get(query)).status).toBe(400);
    expect(loadDiaryHome).not.toHaveBeenCalled();
  });

  it("その週と前後 1 週のデータを、共有キャッシュに残さない形で返す", async () => {
    const res = await get("?d=2026-09-24");

    expect(loadDiaryHome).toHaveBeenCalledWith("user-1", "2026-09-13", "2026-10-03");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ days: {} });
  });
});
