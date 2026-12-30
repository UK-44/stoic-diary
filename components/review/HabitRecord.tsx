"use client";

import { useState, useTransition } from "react";
import { rangeKeys, shiftDateKey } from "@/lib/date";
import { HABIT_GOAL, trackedFrom, type HabitAnswers } from "@/lib/diary/progress";
import { ABSTAIN_KINDS, abstainKind, type AbstainItem } from "@/lib/diary/types";
import { answerHabitCheck } from "@/lib/settings/actions";

export type HabitNote = { date: string; kept: boolean; trigger: string; note: string };

type Props = {
  item: AbstainItem;
  answers: HabitAnswers;
  count: number;
  streak: number;
  /** きっかけや振り返りメモを書いた日（新しい順） */
  notes?: HabitNote[];
  today: string;
  /** 身についた習慣に、改めて取り組めるか */
  canRestart?: boolean;
};

const slash = (key: string) => key.replaceAll("-", "/");

/** 習慣 1 件の全記録。1 日を 1 マスで表し、身についた後も見返せる。 */
export function HabitRecord({
  item,
  answers,
  count,
  streak,
  notes = [],
  today,
  canRestart,
}: Props) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const kind = ABSTAIN_KINDS.find((k) => k.kind === abstainKind(item))!;
  const from = trackedFrom(item);
  const last = item.formedOn ?? today;
  // 登録前から続けている分も日数に入るので、マスにも出す（長すぎる場合は直近の 66 日）。
  const earliest = shiftDateKey(from, -HABIT_GOAL);
  const days = rangeKeys(item.since > earliest ? item.since : earliest, last);

  const again = () => {
    setError(null);
    startTransition(async () => {
      const r = await answerHabitCheck(item.id, "again").catch(() => null);
      if (!r?.ok) setError(r?.error ?? "保存に失敗しました");
    });
  };

  return (
    <li aria-label={item.name} className="panel flex flex-col gap-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs leading-5 text-zinc-400">{item.cue || kind.label}</p>
          <p className="text-[15px] leading-7 wrap-anywhere">{item.name}</p>
        </div>
        <div className="shrink-0 text-right tabular-nums text-zinc-400">
          <p className="text-sm">
            <span className="text-xl text-zinc-50">{count}</span>
            {item.formedOn ? "日" : "日目"}
          </p>
          {!item.formedOn && <p className="text-xs leading-5">(連続{streak}日)</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {days.map((key) => {
          const before = key < from;
          const kept = answers[key]?.kept;
          const label = before ? "登録前" : kept === undefined ? "未回答" : kept ? "OK" : "NG";
          return (
            <span
              key={key}
              title={`${slash(key)} ${label}`}
              className={`size-3 rounded-[3px] ${
                before
                  ? "bg-zinc-500"
                  : kept === undefined
                    ? "bg-zinc-700"
                    : kept
                      ? "bg-zinc-100"
                      : "bg-red-400"
              }`}
            />
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-zinc-500">
          {slash(item.since)} から{item.formedOn && `・${slash(item.formedOn)} に身についた`}
        </p>
        {canRestart && (
          <button type="button" disabled={isPending} onClick={again} className="btn-quiet shrink-0">
            もう一度取り組む
          </button>
        )}
      </div>
      {notes.length > 0 && (
        <details>
          <summary className="cursor-pointer py-1 text-xs text-zinc-400">
            メモ {notes.length}件
          </summary>
          <ul className="flex flex-col gap-3 pt-2">
            {notes.map((n) => (
              <li key={n.date}>
                <p className="text-xs text-zinc-500">
                  {slash(n.date)}{" "}
                  <span className={n.kept ? "" : "text-red-400"}>{n.kept ? "OK" : "NG"}</span>
                </p>
                {n.trigger && (
                  <p className="text-sm leading-6 wrap-anywhere">きっかけ: {n.trigger}</p>
                )}
                {n.note && <p className="text-sm leading-6 wrap-anywhere">{n.note}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </li>
  );
}
