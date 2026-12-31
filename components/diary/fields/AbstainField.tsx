"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { HABIT_GOAL, habitsOn, isActive } from "@/lib/diary/progress";
import type { AbstainAnswer, AbstainItem, AbstainProgress, AbstainValue } from "@/lib/diary/types";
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
 * 習慣。1 つずつ「OK（守った）/ NG（破った）」で答える。
 * 答えた習慣は 1 行に縮める。行の背景は 66 日までの進捗を表す。
 * 行を押すと開き、連続日数・開始日・振り返りメモ・答えの変更が出る。
 * 答えた直後はそのまま書けるよう開いておき、次の習慣に答えたら閉じる。
 * 答えていないものは未回答のまま残す（守ったことにしない）。破った日はきっかけを書く。
 */
export function AbstainField({ dateKey, progress, items, value, onChange }: Props) {
  // 答えを取り消して付け直しても、書いた文と、最初に答えた時刻（0 に戻るかの判定に使う）を保つ。
  const removed = useRef<AbstainValue>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});

  if (!items.some(isActive)) {
    return (
      <Link
        href="/settings/diary"
        className="px-1 py-2 text-[15px] text-zinc-500 hover:text-zinc-300"
      >
        習慣を決める →
      </Link>
    );
  }
  const shown = habitsOn(items, value, dateKey);
  if (shown.length === 0) {
    return <p className="px-1 py-2 text-[15px] text-zinc-500">この日はまだ約束がありません。</p>;
  }

  const answer = (item: AbstainItem, kept: boolean) => {
    const current = value[item.id];
    if (current?.kept === kept) {
      setOpen((prev) => ({ ...prev, [item.id]: false }));
      removed.current[item.id] = current;
      const next = { ...value };
      delete next[item.id];
      onChange(next);
      return;
    }
    setOpen({ [item.id]: true });
    const base = current ?? removed.current[item.id];
    onChange({
      ...value,
      [item.id]: {
        ...base,
        name: item.name,
        kept,
        trigger: base?.trigger ?? "",
        at: base?.at ?? new Date().toISOString(),
      },
    });
  };

  return (
    <ul className="flex flex-col gap-1.5">
      {shown.map((item) => (
        <HabitRow
          key={item.id}
          item={item}
          progress={progress[item.id]}
          current={value[item.id]}
          open={!!open[item.id]}
          onToggle={() => setOpen((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
          onAnswer={(kept) => answer(item, kept)}
          onWrite={(next) => onChange({ ...value, [item.id]: next })}
        />
      ))}
    </ul>
  );
}

function HabitRow({
  item,
  progress = { count: 0, streak: 0, restarted: false, ask: false },
  current,
  open,
  onToggle,
  onAnswer,
  onWrite,
}: {
  item: AbstainItem;
  progress?: AbstainProgress;
  current?: AbstainAnswer;
  open: boolean;
  onToggle: () => void;
  onAnswer: (kept: boolean) => void;
  onWrite: (next: AbstainAnswer) => void;
}) {
  const { count, streak, restarted, ask } = progress;
  const cue = item.cue && (
    <span className="block text-[15px] leading-6 text-amber-200 wrap-anywhere">{item.cue}</span>
  );
  const writeNote = (note: string) => {
    if (!current) return;
    const next = { ...current, note };
    if (note === "") delete (next as AbstainAnswer).note; // 保存後の形と揃える
    onWrite(next);
  };
  const buttons = (
    <div className="flex shrink-0 gap-1.5">
      {[true, false].map((kept) => (
        <button
          key={String(kept)}
          type="button"
          aria-pressed={current?.kept === kept}
          onClick={() => onAnswer(kept)}
          className={`choice h-11 w-12 ${kept ? "" : "choice-bad"} ${current ? "" : "bg-zinc-700 text-zinc-50"}`}
        >
          {kept ? "OK" : "NG"}
        </button>
      ))}
    </div>
  );

  return (
    <li aria-label={item.name} className="relative overflow-hidden rounded-[10px] bg-zinc-900">
      <div
        role="progressbar"
        aria-label="66日までの進捗"
        aria-valuemax={HABIT_GOAL}
        aria-valuenow={Math.min(count, HABIT_GOAL)}
        className="absolute inset-y-0 left-0 bg-zinc-100/10 transition-[width] duration-300"
        style={{ width: `${Math.min(count / HABIT_GOAL, 1) * 100}%` }}
      />
      <div className="relative px-3">
        <div className={`flex items-center gap-2.5 ${current ? "" : "min-h-16"}`}>
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${item.name} の詳細`}
            onClick={onToggle}
            className={`flex min-w-0 flex-1 items-center gap-2.5 text-left ${
              current ? "min-h-11 py-2" : "py-2.5"
            }`}
          >
            {current && (
              <span
                className={`w-8 shrink-0 rounded-md text-center text-xs leading-[22px] text-zinc-950 ${
                  current.kept ? "bg-zinc-100" : "bg-red-400"
                }`}
              >
                {current.kept ? "OK" : "NG"}
              </span>
            )}
            <span className="min-w-0 flex-1">
              {!current && cue}
              <span className="block text-[15px] leading-6 wrap-anywhere">{item.name}</span>
            </span>
            {current && (
              <span className="flex shrink-0 items-center gap-2 text-[13px] tabular-nums text-zinc-300">
                {current.note && !open && <NoteIcon />}
                {count}日目
                <Chevron open={open} />
              </span>
            )}
          </button>
          {!current && buttons}
        </div>

        {open && (
          <p className="pb-2.5 text-[13px] leading-5 tabular-nums text-zinc-300">
            {count}日目 (連続{streak}日)・{item.since.replaceAll("-", "/")} から
            {restarted && "・やり直し"}
          </p>
        )}
        {current?.kept === false && (
          <WrappingInput
            value={current.trigger}
            placeholder="何がきっかけだったか？"
            onChange={(trigger) => onWrite({ ...current, trigger })}
            className="field mb-2.5 py-0"
          />
        )}
        {open && current && (
          <>
            <WrappingInput
              value={current.note ?? ""}
              placeholder="振り返りメモ"
              onChange={writeNote}
              className="field mb-2.5 py-0"
            />
            <div className="flex items-center gap-2.5 pb-2.5">
              <span className="min-w-0 flex-1">{cue}</span>
              {buttons}
            </div>
          </>
        )}
        {ask && (
          <div className="pb-2.5">
            <HabitCheck itemId={item.id} count={count} />
          </div>
        )}
      </div>
    </li>
  );
}

function NoteIcon() {
  return (
    <svg
      role="img"
      aria-label="メモあり"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
    </svg>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
