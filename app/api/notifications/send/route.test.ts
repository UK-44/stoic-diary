// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendDueNotifications } = vi.hoisted(() => ({ sendDueNotifications: vi.fn() }));
vi.mock("@/lib/notification/send-due", () => ({ sendDueNotifications }));

import { POST } from "./route";

const post = (authorization?: string) =>
  POST(
    new Request("http://localhost/api/notifications/send", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "secret");
  sendDueNotifications.mockResolvedValue(2);
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/notifications/send", () => {
  it("正しい CRON_SECRET なら送信し、件数を返す", async () => {
    const res = await post("Bearer secret");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 2 });
  });

  it.each([undefined, "Bearer wrong", "secret"])("認証が %s なら 401", async (authorization) => {
    expect((await post(authorization)).status).toBe(401);
    expect(sendDueNotifications).not.toHaveBeenCalled();
  });

  it("CRON_SECRET が未設定なら、空の認証でも通さない", async () => {
    vi.stubEnv("CRON_SECRET", "");

    expect((await post("Bearer ")).status).toBe(401);
  });
});
