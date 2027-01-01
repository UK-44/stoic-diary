// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, loadDiaryHome } = vi.hoisted(() => ({
  prisma: {
    user: { findUniqueOrThrow: vi.fn() },
    diaryEntry: { findUnique: vi.fn() },
    dayEvaluation: { upsert: vi.fn() },
    aiUsage: { aggregate: vi.fn(), create: vi.fn(), update: vi.fn() },
  },
  loadDiaryHome: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma }));
vi.mock("@/lib/diary/home-data", () => ({ loadDiaryHome }));

import { evaluateDay } from "./evaluate-day";

const fetchMock = vi.fn();
const output = { review: " 講評 ", score: 4, headline: "一言" };
/** SDK の下の通信だけを差し替える（リクエストの形とエラーの種類は本物を通す）。 */
const reply = (body: object, status = 200) =>
  fetchMock.mockImplementation(async () => Response.json(body, { status, headers: { "retry-after-ms": "1" } }));
const message = (o: object = {}) => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-haiku-5-5",
  content: [
    { type: "thinking", thinking: "", signature: "s" },
    { type: "text", text: JSON.stringify(output) },
  ],
  stop_reason: "end_turn",
  usage: { input_tokens: 3000, output_tokens: 1500 },
  ...o,
});
const run = () => evaluateDay("user-1", "2026-09-24");
const mockDay = (memo: string) =>
  loadDiaryHome.mockResolvedValue({
    today: "2026-09-24",
    loadedAt: 1,
    components: [{ componentId: "c1", key: "memo", name: "メモ", type: "RICH_TEXT", config: {} }],
    habitChecks: {},
    habitAnswers: {},
    days: { "2026-09-24": { values: { c1: memo }, evaluation: null } },
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubGlobal("fetch", fetchMock);
  prisma.user.findUniqueOrThrow.mockResolvedValue({
    aspiration: "静かな人",
    longTermGoal: "完走",
    longTermGoalDate: new Date("2027-03-01T00:00:00Z"),
  });
  prisma.diaryEntry.findUnique.mockResolvedValue({ id: "entry-1" });
  prisma.aiUsage.aggregate.mockResolvedValue({ _sum: { costMicroUsd: null } });
  prisma.aiUsage.create.mockResolvedValue({ id: "usage-1" });
  prisma.aiUsage.update.mockResolvedValue({});
  mockDay("<p>10km 走った</p>");
  reply(message());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("evaluateDay", () => {
  it("Haiku に記録を渡し、返ってきた評価を保存する", async () => {
    const result = await run();

    const request = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(request).toMatchObject({ model: "claude-haiku-5-5", output_config: { effort: "medium" } });
    expect(request.messages[0].content).toContain("10km 走った");
    expect(request.messages[0].content).toContain('期限="2027-03-01"');

    const evaluation = { score: 4, headline: "一言", review: "講評" };
    expect(result).toEqual({
      ok: true,
      evaluation: { ...evaluation, evaluatedAt: expect.any(String), stale: false },
      savedAt: expect.any(Number),
    });
    expect(prisma.dayEvaluation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { entryId: "entry-1" },
        update: expect.objectContaining(evaluation),
        create: expect.objectContaining({ entryId: "entry-1", ...evaluation }),
      }),
    );
  });

  it("自分の日記だけを、前の 7 日とともに読む", async () => {
    await run();

    expect(loadDiaryHome).toHaveBeenCalledWith("user-1", "2026-09-17", "2026-09-24");
    expect(prisma.diaryEntry.findUnique.mock.calls[0][0].where.userId_date.userId).toBe("user-1");
  });

  it("呼び出す前に最大額を記録し、終わったら実際の額にする", async () => {
    await run();

    const reserved = prisma.aiUsage.create.mock.calls[0][0].data.costMicroUsd;
    expect(reserved).toBeGreaterThan(8000); // 出力の上限 8,000 トークン × 2 回分以上
    expect(prisma.aiUsage.create.mock.invocationCallOrder[0]).toBeLessThan(
      fetchMock.mock.invocationCallOrder[0],
    );
    expect(prisma.aiUsage.update).toHaveBeenCalledWith({
      where: { id: "usage-1" },
      data: { inputTokens: 3000, outputTokens: 1500, costMicroUsd: 1050 }, // $0.00105
    });
  });

  it("今月（JST）の合計が 500 円分に届くなら呼び出さない", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-09-24T03:00:00Z") });
    prisma.aiUsage.aggregate.mockResolvedValue({ _sum: { costMicroUsd: 2_495_000 } });

    const result = await run();
    vi.useRealTimers();

    expect(result).toEqual({ ok: false, error: expect.stringContaining("500円") });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.aiUsage.aggregate.mock.calls[0][0].where).toEqual({
      createdAt: { gte: new Date("2026-08-31T15:00:00Z") },
    });
  });

  it.each([
    ["API キーが無い", () => vi.stubEnv("ANTHROPIC_API_KEY", ""), "API キーが設定されていない"],
    ["日記が無い", () => prisma.diaryEntry.findUnique.mockResolvedValue(null), "書くと評価できます"],
    ["何も書いていない", () => mockDay("<p></p>"), "書くと評価できます"],
    ["記録が長すぎる", () => mockDay("あ".repeat(20_001)), "長すぎる"],
  ])("%sなら、料金をかけずに理由を返す", async (_, arrange, error) => {
    arrange();

    expect(await run()).toEqual({ ok: false, error: expect.stringContaining(error) });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.aiUsage.create).not.toHaveBeenCalled();
  });

  it.each([
    [401, "API キーが正しくない"],
    [402, "残高が足りない"],
    [429, "混み合っています"],
    [529, "混み合っています"],
    [500, "もう一度押してください"],
  ])("API が %s を返したら理由を伝え、料金は 0 にして前の評価を残す", async (status, error) => {
    reply({ type: "error", error: { type: "x", message: "x" } }, status);

    expect(await run()).toEqual({ ok: false, error: expect.stringContaining(error) });
    expect(prisma.aiUsage.update.mock.calls[0][0].data.costMicroUsd).toBe(0);
    expect(prisma.dayEvaluation.upsert).not.toHaveBeenCalled();
  });

  it("通信が切れて額が分からないときは、最大額のまま数えておく", async () => {
    fetchMock.mockRejectedValue(new TypeError("network"));

    expect(await run()).toEqual({ ok: false, error: expect.stringContaining("もう一度") });
    expect(prisma.aiUsage.update).not.toHaveBeenCalled();
  });

  it.each([
    ["AI が断った", { stop_reason: "refusal", content: [] }, "控えました"],
    [
      "書いている途中で AI が断った",
      { stop_reason: "refusal", content: [{ type: "text", text: '{"review": "途中' }] },
      "控えました",
    ],
    ["途中で切れた", { stop_reason: "max_tokens", content: [] }, "もう一度"],
    ["形が違う", { content: [{ type: "text", text: '{"score": 9}' }] }, "もう一度"],
  ])("%sときは、前の評価を残す", async (_, o, error) => {
    reply(message(o));

    expect(await run()).toEqual({ ok: false, error: expect.stringContaining(error) });
    expect(prisma.dayEvaluation.upsert).not.toHaveBeenCalled();
    // 使えない回答でも、かかった料金は実際の額で残す。
    expect(prisma.aiUsage.update.mock.calls[0][0].data.inputTokens).toBe(3000);
  });
});
