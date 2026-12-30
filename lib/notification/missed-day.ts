import { prisma } from "@/lib/db";
import { dateToKey, rangeKeys, shiftDateKey, todayKey } from "@/lib/date";
import {
  groupAnswers,
  habitProgress,
  isActive,
  trackedFrom,
  type HabitAnswers,
} from "@/lib/diary/progress";
import { MAX_DAYS_WITHOUT_OK, RESTART_RULE_FROM } from "@/lib/diary/restart";
import type { AbstainConfig } from "@/lib/diary/types";

/** 設定画面に出す説明（実際に届く文言は missedDayMessage がその場で作る）。 */
export const MISSED_DAY_LABEL = "習慣が0に戻りそうなとき、その前に知らせる";

/**
 * 昨日も今日も答えていない、または OK が途絶えていて、今日で 0 に戻る習慣があるときの文言。無ければ null。
 * ロック画面に出るため、習慣の名前は入れない。
 */
export async function missedDayMessage(userId: string, now: Date): Promise<string | null> {
  const component = await prisma.diaryComponent.findUnique({
    where: { userId_key: { userId, key: "abstain" } },
    select: { id: true, config: true },
  });
  const items = (((component?.config ?? {}) as AbstainConfig).items ?? []).filter(isActive);
  if (!component || items.length === 0) return null;

  const values = await prisma.diaryEntryValue.findMany({
    where: { componentId: component.id, entry: { userId } },
    select: { value: true, entry: { select: { date: true } } },
  });
  const answers = groupAnswers(
    values.map((v) => ({ date: dateToKey(v.entry.date), value: v.value })),
  );

  const today = todayKey(now);
  const yesterday = shiftDateKey(today, -1);
  const weekStart = shiftDateKey(today, 1 - MAX_DAYS_WITHOUT_OK);
  /** 今日 OK なら（または答えれば）戻らずに済む習慣の、失う日数。 */
  const atRisk = (test: (answers: HabitAnswers) => boolean, since: string) =>
    items
      .filter(
        (it) =>
          since >= RESTART_RULE_FROM && trackedFrom(it) <= since && test(answers[it.id] ?? {}),
      )
      .map((it) => habitProgress(it, answers[it.id] ?? {}, today, now.getTime()).count)
      .filter((count) => count > 0); // すでに 0 なら失うものが無いので、毎日は知らせない

  const unanswered = atRisk((a) => !a[yesterday] && !a[today], yesterday);
  if (unanswered.length > 0) {
    const most = Math.max(...unanswered);
    return unanswered.length === 1
      ? `昨日答えていない習慣があります。今日も答えなければ、${most}日が0に戻ります。`
      : `昨日答えていない習慣が${unanswered.length}つあります。今日も答えなければ、最大${most}日が0に戻ります。`;
  }
  const withoutOk = atRisk((a) => !rangeKeys(weekStart, today).some((d) => a[d]?.kept), weekStart);
  if (withoutOk.length > 0) {
    return `${MAX_DAYS_WITHOUT_OK - 1}日続けてOKの無い習慣があります。今日もOKが無ければ、${Math.max(...withoutOk)}日が0に戻ります。`;
  }
  return null;
}
