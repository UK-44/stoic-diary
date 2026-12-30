import { prisma } from "@/lib/db";
import { dateKeyToUtcDate, dateToKey, rangeKeys, todayKey } from "@/lib/date";
import { groupAnswers } from "./progress";
import type { ComponentValue, DayData, DiaryHomeData, HabitValue } from "./types";

/**
 * Home の表示に必要なデータを、from〜to の全日付分まとめて取得する。
 * 日付の切り替えはこのデータだけで完結するので、切り替えのたびの通信が要らない。
 *
 * DB 往復がそのまま待ち時間になるため、クエリは互いに依存させず 1 回の並列取得で揃える
 * （リレーションの include / select は往復が増えるので使わず、entryId で突き合わせる）。
 */
export async function loadDiaryHome(
  userId: string,
  from: string,
  to: string,
): Promise<DiaryHomeData> {
  const loadedAt = Date.now(); // 必ずクエリより前に取る（保存との前後関係の判定に使う）
  const range = { gte: dateKeyToUtcDate(from), lte: dateKeyToUtcDate(to) };

  const [components, entries, values, habitValues, evaluations] = await Promise.all([
    prisma.diaryComponent.findMany({
      where: { userId },
      orderBy: { order: "asc" },
      select: { id: true, key: true, name: true, type: true, config: true },
    }),
    prisma.diaryEntry.findMany({
      where: { userId },
      select: { id: true, date: true, updatedAt: true },
    }),
    prisma.diaryEntryValue.findMany({
      where: { entry: { userId, date: range } },
      select: { entryId: true, componentId: true, value: true },
    }),
    prisma.diaryEntryValue.findMany({
      where: { entry: { userId }, component: { type: { in: ["HABIT", "ABSTAIN"] } } },
      select: { entryId: true, componentId: true, value: true },
    }),
    prisma.dayEvaluation.findMany({
      where: { entry: { userId, date: range } },
      select: {
        entryId: true,
        score: true,
        headline: true,
        review: true,
        nextAction: true,
        evaluatedAt: true,
      },
    }),
  ]);

  const dateByEntryId = new Map<string, string>();
  const days: Record<string, DayData | null> = Object.fromEntries(
    rangeKeys(from, to).map((key) => [key, null]),
  );
  const evaluationByEntryId = new Map(evaluations.map(({ entryId, ...e }) => [entryId, e]));
  for (const e of entries) {
    const key = dateToKey(e.date);
    dateByEntryId.set(e.id, key);
    if (!(key in days)) continue;
    const evaluation = evaluationByEntryId.get(e.id);
    days[key] = {
      values: {},
      evaluation: evaluation
        ? {
            ...evaluation,
            evaluatedAt: evaluation.evaluatedAt.toISOString(),
            stale: e.updatedAt > evaluation.evaluatedAt,
          }
        : null,
    };
  }
  for (const v of values) {
    const day = days[dateByEntryId.get(v.entryId) ?? ""];
    if (day) day.values[v.componentId] = v.value as ComponentValue;
  }

  const habitChecks: Record<string, string[]> = {};
  for (const v of habitValues) {
    const date = dateByEntryId.get(v.entryId);
    if (!date) continue;
    for (const [habitId, checked] of Object.entries((v.value as HabitValue | null) ?? {})) {
      if (checked === true) (habitChecks[`${v.componentId}:${habitId}`] ??= []).push(date);
    }
  }

  return {
    userId,
    loadedAt,
    today: todayKey(),
    components: components.map(({ id, config, ...c }) => ({
      ...c,
      componentId: id,
      config: (config ?? {}) as DiaryHomeData["components"][number]["config"],
    })),
    entryDates: [...dateByEntryId.values()],
    habitChecks,
    habitAnswers: groupAnswers(
      habitValues.flatMap((v) => {
        const date = dateByEntryId.get(v.entryId);
        return date ? [{ date, value: v.value }] : [];
      }),
    ),
    days,
  };
}
