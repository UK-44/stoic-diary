"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { HABIT_GOAL } from "@/lib/diary/progress";
import {
  ABSTAIN_KINDS,
  abstainKind,
  type AbstainItem,
  type AbstainProgress,
  type AbstainValue,
} from "@/lib/diary/types";
import { HabitCheck } from "./HabitCheck";
import { WrappingInput } from "./WrappingInput";

type Props = {
  dateKey: string;
  /** 習慣の id → この日の時点での進み具合 */
  progress: Record<string, AbstainProgress>;
  items: AbstainItem[];
  value: AbstainValue;
  onChange: (next: AbstainValue) => void;
};

/**
 * 習慣。決めた「やること」「やらないこと」を毎日並べ、1 つずつ「OK（守った）/ NG（破った）」で答える。
 * いつからの約束かと、OK の日数・連続日数・66 日までの進捗を添え、約束する前と身についた後の日には出さない（その日に答えがあれば残す）。
 * 答えていないものは未回答のまま残す（守ったことにしない）。破った日はきっかけを書く。
 * 答えた習慣には、任意で振り返りメモを残せる。
 */
export function AbstainField({ dateKey, progress, items, value, onChange }: Props) {
  // 答えを取り消して付け直しても、書いた文と、最初に答えた時刻（0 に戻るかの判定に使う）を保つ。
  const removed = useRef<AbstainValue>({});
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});

  if (items.filter((item) => !item.formedOn).length === 0) {
    return (
      <Link href="/settings/diary" className="py-2 text-[15px] text-zinc-500 hover:text-zinc-300">
        習慣を決める →
      </Link>
    );
  }

  const active = items.filter(
    (item) =>
      value[item.id] || (item.since <= dateKey && !(item.formedOn && item.formedOn <= dateKey)),
  );
  if (active.length === 0) {
    return <p className="py-2 text-[15px] text-zinc-500">この日はまだ約束がありません。</p>;
  }

  const answer = (item: AbstainItem, kept: boolean) => {
    const current = value[item.id];
    if (current?.kept === kept) {
      removed.current[item.id] = current;
      const next = { ...value };
      delete next[item.id];
      onChange(next);
      return;
    }
    const base = current ?? removed.current[item.id];
    onChange({
      ...value,
      [item.id]: {
        ...base,
        kind: abstainKind(item),
        name: item.name,
        kept,
        trigger: base?.trigger ?? "",
        at: base?.at ?? new Date().toISOString(),
      },
    });
  };

  const writeNote = (id: string, note: string) => {
    setOpenNotes((prev) => ({ ...prev, [id]: true })); // 空にしても、書いている間は欄を閉じない
    const next = { ...value[id], note };
    if (note === "") delete (next as { note?: string }).note; // 保存後の形と揃える
    onChange({ ...value, [id]: next });
  };

  const renderList = (list: AbstainItem[]) => (
    <ul className="flex flex-col gap-6.5">
      {list.map((item) => {
        const current = value[item.id];
        const noteOpen = current && (openNotes[item.id] || !!current.note);
        const { count, streak, restarted, ask } = progress[item.id] ?? { count: 0, streak: 0 };
        return (
          <li key={item.id} aria-label={item.name} className="flex flex-col">
            <div className="flex items-start gap-1.5">
              <div className="min-w-0 flex-1">
                {item.cue && <p className="text-xs leading-5 text-zinc-400">{item.cue}</p>}
                <p className="text-[15px] leading-7 wrap-anywhere">{item.name}</p>
              </div>
              {[true, false].map((kept) => (
                <button
                  key={String(kept)}
                  type="button"
                  aria-pressed={current?.kept === kept}
                  onClick={() => answer(item, kept)}
                  className={`choice h-11 w-13 shrink-0 ${kept ? "" : "choice-bad"}`}
                >
                  {kept ? "OK" : "NG"}
                </button>
              ))}
            </div>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5 text-sm leading-6 tabular-nums text-zinc-300">
              <span>
                {count}日目 (連続{streak}日)
              </span>
              <span className="flex-1 whitespace-nowrap text-right text-xs text-zinc-500">
                {item.since.replaceAll("-", "/")} から{restarted && "・やり直し"}
              </span>
              {current && !noteOpen && (
                <button
                  type="button"
                  aria-label={`${item.name} のメモを書く`}
                  onClick={() => setOpenNotes((prev) => ({ ...prev, [item.id]: true }))}
                  className="-my-2 -mr-2 ml-auto p-2 text-xs text-zinc-300"
                >
                  ＋ メモ
                </button>
              )}
            </p>
            <div
              role="progressbar"
              aria-label="66日までの進捗"
              aria-valuemax={HABIT_GOAL}
              aria-valuenow={Math.min(count, HABIT_GOAL)}
              className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-700"
            >
              <div
                className="h-full rounded-full bg-zinc-100 transition-[width] duration-300"
                style={{ width: `${Math.min(count / HABIT_GOAL, 1) * 100}%` }}
              />
            </div>
            {current?.kept === false && (
              <WrappingInput
                value={current.trigger}
                placeholder="何がきっかけだったか？"
                onChange={(trigger) => onChange({ ...value, [item.id]: { ...current, trigger } })}
                className="field mt-2 py-0"
              />
            )}
            {noteOpen && (
              <WrappingInput
                value={current.note ?? ""}
                placeholder="振り返りメモ"
                autoFocus={!current.note}
                onChange={(note) => writeNote(item.id, note)}
                className="field mt-2 py-0"
              />
            )}
            {ask && <HabitCheck itemId={item.id} count={count} />}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="flex flex-col gap-8">
      {ABSTAIN_KINDS.map(({ kind, label }) => {
        const list = active.filter((item) => abstainKind(item) === kind);
        if (list.length === 0) return null;
        return (
          <section key={kind} aria-label={label} className="flex flex-col gap-2">
            <h3 className="text-xs text-zinc-400">{label}</h3>
            {renderList(list)}
          </section>
        );
      })}
    </div>
  );
}
