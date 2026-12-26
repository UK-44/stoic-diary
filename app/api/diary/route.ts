import { getCurrentUserId } from "@/lib/auth";
import { isDateKey, shiftDateKey, weekKeys } from "@/lib/date";
import { loadDiaryHome } from "@/lib/diary/home-data";

/** GET /api/diary?d=YYYY-MM-DD: その日を含む週と前後 1 週（計 3 週間）の日記データを返す。 */
export async function GET(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });

  const d = new URL(request.url).searchParams.get("d") ?? "";
  if (!isDateKey(d) || Number.isNaN(Date.parse(d))) {
    return Response.json({ error: "日付の形式が不正です" }, { status: 400 });
  }

  const week = weekKeys(d);
  const data = await loadDiaryHome(userId, shiftDateKey(week[0], -7), shiftDateKey(week[6], 7));
  return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
