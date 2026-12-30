import { prisma } from "@/lib/db";
import { missedDayMessage } from "./missed-day";
import { sendToUser } from "./push";
import { nextOccurrence } from "./schedule";

/** 定期実行が止まっていた場合など、これより遅れた分は送らずに次回へ回す。 */
const MAX_DELAY_MS = 30 * 60 * 1000;

/** 送信時刻になった通知をすべて送り、送った件数を返す。 */
export async function sendDueNotifications(now: Date): Promise<number> {
  const due = await prisma.notification.findMany({
    where: { enabled: true, nextSendAt: { lte: now } },
  });

  const results = await Promise.all(
    due.map(async (n) => {
      // 先に次回へ進めた呼び出しだけが送る（同時に呼ばれても二重に送らない）。
      const claimed = await prisma.notification.updateMany({
        where: { id: n.id, enabled: true, nextSendAt: n.nextSendAt },
        data: { nextSendAt: nextOccurrence(n.time, now) },
      });
      if (claimed.count === 0) return false;
      if (now.getTime() - n.nextSendAt.getTime() > MAX_DELAY_MS) return false;
      const message =
        n.kind === "MISSED_DAY" ? await missedDayMessage(n.userId, now) : n.message;
      if (message === null) return false;
      return (await sendToUser(n.userId, message)) > 0;
    }),
  );
  return results.filter(Boolean).length;
}
