import { getCurrentUserId } from "@/lib/auth";
import { evaluateDay } from "@/lib/ai/evaluate-day";
import { isDateKey } from "@/lib/date";

/** AI の応答を待つ時間（再試行 1 回を含む）。 */
export const maxDuration = 120;

/**
 * POST /api/diary/evaluation { dateKey }: その日の記録を AI に評価させる。
 * Server Action は 1 つずつ順に実行され、評価を待つ間の自動保存が止まってしまうため、ここで受ける。
 */
export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return Response.json({ ok: false, error: "ログインし直してください。" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { dateKey?: unknown } | null;
  const dateKey = body?.dateKey;
  if (typeof dateKey !== "string" || !isDateKey(dateKey) || Number.isNaN(Date.parse(dateKey))) {
    return Response.json({ ok: false, error: "日付の形式が不正です" }, { status: 400 });
  }
  return Response.json(await evaluateDay(userId, dateKey));
}
