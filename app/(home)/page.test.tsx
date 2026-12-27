import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { user, loadDiaryHome } = vi.hoisted(() => ({
  user: {
    current: {
      aspiration: null as string | null,
      longTermGoal: null as string | null,
      longTermGoalDate: null as Date | null,
    },
  },
  loadDiaryHome: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  requireUserId: vi.fn(async () => "user-1"),
  requireUser: vi.fn(async () => user.current),
}));
vi.mock("@/lib/diary/home-data", () => ({ loadDiaryHome }));
vi.mock("@/components/diary/DiaryHome", () => ({
  DiaryHome: (props: object) => <pre data-testid="home">{JSON.stringify(props)}</pre>,
}));

import Home from "./page";

const loaded = { components: [{ componentId: "c1" }] };
async function renderHome(d?: string) {
  render(await Home({ searchParams: Promise.resolve(d === undefined ? {} : { d }) }));
  return JSON.parse(screen.getByTestId("home").textContent!);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-24T03:00:00Z")); // JST 2026-09-24（木）
  user.current = { aspiration: null, longTermGoal: null, longTermGoalDate: null };
  loadDiaryHome.mockResolvedValue(loaded);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Home ページ", () => {
  it.each([undefined, "yesterday"])("?d=%s なら今日（JST）の週を読み込む", async (d) => {
    await renderHome(d);

    expect(loadDiaryHome).toHaveBeenCalledWith("user-1", "2026-09-20", "2026-09-26");
  });

  it("?d= の日付を含む週を読み込む", async () => {
    await renderHome("2026-01-05");

    expect(loadDiaryHome).toHaveBeenCalledWith("user-1", "2026-01-04", "2026-01-10");
  });

  it("読み込んだデータと目指す姿・長期目標を渡す", async () => {
    user.current = {
      aspiration: "静かな人",
      longTermGoal: "フルマラソン完走",
      longTermGoalDate: new Date("2027-03-01T00:00:00Z"),
    };

    expect(await renderHome()).toEqual({
      initial: loaded,
      goals: {
        aspiration: "静かな人",
        longTermGoal: "フルマラソン完走",
        longTermGoalDate: "2027-03-01",
      },
    });
    expect(loadDiaryHome).toHaveBeenCalledTimes(1);
  });

  it("初回ログインで項目がまだ無ければ、既定の項目が作られた後に読み直す", async () => {
    loadDiaryHome.mockResolvedValueOnce({ components: [] });

    expect((await renderHome()).initial).toEqual(loaded);
    expect(loadDiaryHome).toHaveBeenCalledTimes(2);
  });
});
