import { dateKeyToUtcDate, dayCount, shiftDateKey, todayKey } from "@/lib/date";
import { findRestarts, restartAsOf } from "./restart";
import { isAbstainValue, type AbstainItem, type AbstainProgress, type AbstainValue } from "./types";

// 習慣は、経過日数ではなく繰り返しで身につくという考えで、OK の回数を数える。

/** 身についたかを問う回数（自動的にできるまでの中央値が 66 日という研究による）。 */
export const HABIT_GOAL = 66;
/** 「まだ」と答えたあと、次に問うまでの OK の回数。 */
const ASK_AGAIN_AFTER = 22;
/** addedOn を残す前に登録した習慣を、登録したとみなす日。 */
export const FIRST_TRACKED_DAY = "2026-12-30";

/** 日付 → その日の答え */
export type HabitAnswers = Record<string, { kept: boolean; at?: string }>;

/** 日ごとの値を、習慣ごとの答えにまとめ直す（習慣の id → 日付 → 答え）。 */
export function groupAnswers(
  rows: { date: string; value: unknown }[],
): Record<string, HabitAnswers> {
  const out: Record<string, HabitAnswers> = {};
  for (const { date, value } of rows) {
    if (!isAbstainValue(value)) continue;
    for (const [id, { kept, at }] of Object.entries(value)) {
      (out[id] ??= {})[date] = at === undefined ? { kept } : { kept, at };
    }
  }
  return out;
}

export const isActive = (item: AbstainItem) => item.formedOn === undefined;

/** その日に出す習慣。約束する前と身についた後の日には出さない（その日に答えがあれば残す）。 */
export const habitsOn = (items: AbstainItem[], value: AbstainValue, dateKey: string) =>
  items.filter(
    (it) => value[it.id] || (it.since <= dateKey && !(it.formedOn && it.formedOn <= dateKey)),
  );

/** アプリで答え始めた日。それより前から続けている分は、守ってきたものとして数える。 */
export function trackedFrom(item: AbstainItem): string {
  const addedOn = item.addedOn ?? FIRST_TRACKED_DAY;
  return item.since > addedOn ? item.since : addedOn;
}

/** dateKey の時点での進み具合。身についた習慣は、その日で止める。 */
export function habitProgress(
  item: AbstainItem,
  answers: HabitAnswers,
  dateKey: string,
  now: number,
): AbstainProgress {
  const asOf = item.formedOn !== undefined && item.formedOn < dateKey ? item.formedOn : dateKey;
  const from = trackedFrom(item);
  const answered = Object.entries(answers).map(([date, { kept, at }]) => ({
    date,
    kept,
    at: at === undefined ? dateKeyToUtcDate(date).getTime() : Date.parse(at),
  }));
  const restart = restartAsOf(findRestarts(answered, from, now), asOf);

  const start = restart ?? from;
  const okDays = Object.keys(answers).filter(
    (date) => answers[date].kept && date >= start && date <= asOf,
  );
  const lastCarried = asOf < from ? asOf : shiftDateKey(from, -1);
  const carried = restart === null ? Math.max(0, dayCount(item.since, lastCarried)) : 0;
  const count = carried + okDays.length;

  // 連続日数は NG か未回答で切れる。ただし、今日の分にまだ答えていないだけなら切らない。
  const waiting = !answers[asOf] && asOf >= todayKey(new Date(now));
  let day = waiting ? shiftDateKey(asOf, -1) : asOf;
  let streak = 0;
  for (; day >= start && answers[day]?.kept; day = shiftDateKey(day, -1)) streak++;
  if (day < start) streak += carried;

  const { notYetOn } = item;
  const ask =
    isActive(item) &&
    count >= HABIT_GOAL &&
    (notYetOn === undefined ||
      (restart !== null && notYetOn < restart) ||
      okDays.filter((date) => date > notYetOn).length >= ASK_AGAIN_AFTER);
  return { count, streak, restarted: restart !== null, ask };
}
