import { dateKeyToUtcDate, shiftDateKey } from "@/lib/date";

// 日記が 2 日続けて未記入なら、習慣の日数を 1 日目からやり直す。
// NG（破った）では戻さない。正直に書くほど損をする仕組みにしないため。

/** この日以降の未記入だけを数える（仕組みを入れる前の空白では戻さない）。 */
export const RESTART_RULE_FROM = "2026-12-31";

/** その日の分を書ける締切。日付が変わってから書くこともあるので、翌朝 4 時（JST）まで待つ。 */
function deadline(dateKey: string): number {
  return dateKeyToUtcDate(dateKey).getTime() + 19 * 60 * 60 * 1000; // JST 翌日 4:00 = UTC 当日 19:00
}

export type WrittenDay = { date: string; createdAt: Date };

/**
 * 習慣の日数が 1 日目に戻った日（古い順）。空白が続いた間は、その間の日もすべて含む。
 * 締切の時点で書いてあったかで決めるので、後からさかのぼって書いても取り消されない。
 */
export function findRestarts(written: WrittenDay[], now: Date): string[] {
  const createdAt = new Map(written.map((d) => [d.date, d.createdAt.getTime()]));
  const restarts: string[] = [];
  for (let first = RESTART_RULE_FROM; ; first = shiftDateKey(first, 1)) {
    const second = shiftDateKey(first, 1);
    const limit = deadline(second);
    if (limit > now.getTime()) return restarts;
    // 0 時を過ぎて「今日」の欄に書いた場合も、向き合ったものとして数える。
    const next = shiftDateKey(second, 1);
    const wrote = [first, second, next].some((key) => (createdAt.get(key) ?? Infinity) <= limit);
    if (!wrote) restarts.push(next);
  }
}

/** dateKey の時点で効いている、いちばん新しいやり直しの日。 */
export function restartAsOf(restarts: string[], dateKey: string): string | null {
  return restarts.findLast((key) => key <= dateKey) ?? null;
}

/** 習慣の日数を数え始める日（約束した日と、やり直した日の遅いほう）。 */
export function countFrom(since: string, restart: string | null): string {
  return restart !== null && restart > since ? restart : since;
}
