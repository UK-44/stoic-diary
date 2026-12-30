import { arrangeComponents, isRetired } from "./fixed";
import { restartAsOf } from "./restart";
import {
  HABIT_TARGET_DAYS,
  type DayData,
  type DiaryHomeData,
  type FixedMessageConfig,
  type HabitConfig,
  type HabitValue,
  type ResolvedForm,
} from "./types";

/**
 * 対象日付の日記フォームを解決する（通信なし・クライアントで日付を切り替えるたびに呼ぶ）。
 * フォーム＝固定の項目＋ユーザーが追加した項目に、その日の入力値と習慣の進捗を合わせたもの。
 */
export function resolveForm(
  data: Pick<DiaryHomeData, "components" | "habitChecks" | "restarts">,
  days: Record<string, DayData | null>,
  dateKey: string,
): ResolvedForm {
  const values = days[dateKey]?.values ?? {};
  const { fixed, custom } = arrangeComponents(data.components);
  return {
    restart: restartAsOf(data.restarts, dateKey),
    components: [
      ...fixed.filter((c) => !isRetired(c.key) || values[c.componentId] != null),
      ...custom,
    ].map((c) => ({
      ...c,
      message:
        c.type === "FIXED_MESSAGE" ? ((c.config as FixedMessageConfig).message ?? "") : null,
      value: values[c.componentId] ?? null,
      habit:
        c.type === "HABIT"
          ? ((c.config as HabitConfig).habits ?? []).map((h) => ({
              id: h.id,
              name: h.name,
              difficulty: h.difficulty,
              targetDays: HABIT_TARGET_DAYS[h.difficulty],
              checkedBefore: countCheckedBefore(data, days, c.componentId, h.id, dateKey),
            }))
          : null,
    })),
  };
}

/**
 * dateKey より前に習慣をチェックした日数。
 * 手元に読み込み済みの日（未保存の編集も含む）はその値を、それ以外はサーバー集計を使う。
 */
function countCheckedBefore(
  data: Pick<DiaryHomeData, "habitChecks">,
  days: Record<string, DayData | null>,
  componentId: string,
  habitId: string,
  dateKey: string,
): number {
  const notLoaded = (data.habitChecks[`${componentId}:${habitId}`] ?? []).filter(
    (d) => d < dateKey && !(d in days),
  );
  const loaded = Object.entries(days).filter(
    ([d, day]) =>
      d < dateKey && (day?.values[componentId] as HabitValue | null | undefined)?.[habitId] === true,
  );
  return notLoaded.length + loaded.length;
}
