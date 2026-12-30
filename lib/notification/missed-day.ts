import { prisma } from "@/lib/db";
import { dateKeyToUtcDate, dateToKey, dayCount, shiftDateKey, todayKey } from "@/lib/date";
import { countFrom, findRestarts, RESTART_RULE_FROM, restartAsOf } from "@/lib/diary/restart";
import type { AbstainConfig } from "@/lib/diary/types";

/**
 * 昨日も今日も未記入で、このままだと習慣の日数が 1 日目に戻るときの文言。知らせる必要が無ければ null。
 */
export async function missedDayMessage(userId: string, now: Date): Promise<string | null> {
  const today = todayKey(now);
  const yesterday = shiftDateKey(today, -1);
  if (yesterday < RESTART_RULE_FROM) return null;

  const [entries, habits] = await Promise.all([
    prisma.diaryEntry.findMany({
      where: { userId, date: { gte: dateKeyToUtcDate(RESTART_RULE_FROM) } },
      select: { date: true, createdAt: true },
    }),
    prisma.diaryComponent.findUnique({
      where: { userId_key: { userId, key: "abstain" } },
      select: { config: true },
    }),
  ]);
  const written = entries.map((e) => ({ date: dateToKey(e.date), createdAt: e.createdAt }));
  if (written.some((d) => d.date === yesterday || d.date === today)) return null;

  const restart = restartAsOf(findRestarts(written, now), today);
  const items = ((habits?.config ?? {}) as AbstainConfig).items ?? [];
  const days = Math.max(0, ...items.map((it) => dayCount(countFrom(it.since, restart), today)));
  if (days <= 1) return null; // 失う日数が無い（すでに 1 日目に戻っている間は、毎日は知らせない）
  return `昨日の日記が未記入です。今日も書かなければ、${days}日目の習慣が1日目に戻ります。`;
}
