import { dateKeyToUtcDate, rangeKeys, shiftDateKey } from "@/lib/date";

// 習慣を 0 からやり直す条件。
// - 2 日続けて答えなかった（日記を書かなければ、すべての習慣が対象になる）
// - 7 日間、OK が 1 度も無かった
// 1 回の NG では戻さない。1 回抜けても影響はほとんど無いが、抜けが重なると定着が弱まる、という
// 研究（Lally ら, 2010）による。何回で戻すかは研究に答えが無く、7 日はこのアプリで決めた値。
// 答えないほうが早く戻るので、NG と正直に答えて損をすることはない。

/** この日以降の未回答だけを数える（仕組みを入れる前の空白では戻さない）。 */
export const RESTART_RULE_FROM = "2026-12-31";

/** OK がこの日数だけ途絶えたら、0 からやり直す。 */
export const MAX_DAYS_WITHOUT_OK = 7;

/** その日の分に答えられる締切。日付が変わってから書くこともあるので、翌朝 4 時（JST）まで待つ。 */
function deadline(dateKey: string): number {
  return dateKeyToUtcDate(dateKey).getTime() + 19 * 60 * 60 * 1000; // JST 翌日 4:00 = UTC 当日 19:00
}

/** 答えた日と、その内容、最初に答えた時刻（ms）。 */
export type AnsweredDay = { date: string; kept: boolean; at: number };

/**
 * 0 からやり直しになった日（古い順）。空白が続いた間は、その間の日もすべて含む。
 * 締切の時点で答えてあったかで決めるので、後からさかのぼって答えても取り消されない。
 */
export function findRestarts(answered: AnsweredDay[], from: string, now: number): string[] {
  const byDate = new Map(answered.map((d) => [d.date, d]));
  const restarts: string[] = [];
  const start = from > RESTART_RULE_FROM ? from : RESTART_RULE_FROM;
  let countedFrom = start; // OK が途絶えた日数を数え始める日
  for (let day = start; ; day = shiftDateKey(day, 1)) {
    const limit = deadline(day);
    if (limit > now) return restarts;
    // 0 時を過ぎて「今日」の欄に答えた場合も、向き合ったものとして数える。
    const next = shiftDateKey(day, 1);
    const inTime = (key: string) => {
      const answer = byDate.get(key);
      return answer && answer.at <= limit ? answer : undefined;
    };

    const previous = shiftDateKey(day, -1);
    const unanswered = previous >= start && ![previous, day, next].some(inTime);
    const first = shiftDateKey(day, 1 - MAX_DAYS_WITHOUT_OK);
    const withoutOk =
      first >= countedFrom && !rangeKeys(first, next).some((key) => inTime(key)?.kept);
    if (unanswered || withoutOk) {
      restarts.push(next);
      countedFrom = next;
    }
  }
}

/** dateKey の時点で効いている、いちばん新しいやり直しの日。 */
export function restartAsOf(restarts: string[], dateKey: string): string | null {
  return restarts.findLast((key) => key <= dateKey) ?? null;
}
