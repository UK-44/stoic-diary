import { createHash, timingSafeEqual } from "node:crypto";
import { sendDueNotifications } from "@/lib/notification/send-due";

const hash = (s: string) => createHash("sha256").update(s).digest();

/**
 * POST /api/notifications/send: 送信時刻になった通知を送る。
 * Supabase の定期実行（docs/notifications-setup.md）から CRON_SECRET つきで呼ばれる。
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(hash(auth), hash(`Bearer ${secret}`))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json({ sent: await sendDueNotifications(new Date()) });
}
