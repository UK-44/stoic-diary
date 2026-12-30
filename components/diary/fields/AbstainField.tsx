"use client";

import Link from "next/link";
import { dayCount } from "@/lib/date";
import type { AbstainItem, AbstainValue } from "@/lib/diary/types";
import { WrappingInput } from "./WrappingInput";

type Props = {
  dateKey: string;
  items: AbstainItem[];
  value: AbstainValue;
  onChange: (next: AbstainValue) => void;
};

/**
 * やらないこと。決めたものを毎日並べ、1 つずつ「守った / 破った」で答える。
 * いつからの約束かを添え、約束する前の日には出さない（その日に答えがあれば残す）。
 * 答えていないものは未回答のまま残す（守ったことにしない）。破った日はきっかけを書く。
 */
export function AbstainField({ dateKey, items, value, onChange }: Props) {
  if (items.length === 0) {
    return (
      <Link href="/settings/diary" className="py-2 text-[15px] text-zinc-500 hover:text-zinc-300">
        やらないことを決める →
      </Link>
    );
  }

  const active = items.filter((item) => item.since <= dateKey || value[item.id]);
  if (active.length === 0) {
    return <p className="py-2 text-[15px] text-zinc-500">この日はまだ約束がありません。</p>;
  }

  const answer = (item: AbstainItem, kept: boolean) => {
    const current = value[item.id];
    if (current?.kept === kept) {
      const next = { ...value };
      delete next[item.id];
      onChange(next);
      return;
    }
    onChange({ ...value, [item.id]: { name: item.name, kept, trigger: current?.trigger ?? "" } });
  };

  return (
    <ul className="flex flex-col">
      {active.map((item) => {
        const current = value[item.id];
        return (
          <li key={item.id} aria-label={item.name} className="flex flex-col">
            <div className="flex items-start gap-4">
              <div className="min-w-0 flex-1 py-2">
                <p className="text-[15px] leading-7 wrap-anywhere">{item.name}</p>
                <p className="text-xs leading-5 text-zinc-500">
                  {item.since.replaceAll("-", "/")} から
                  {item.since <= dateKey && `・${dayCount(item.since, dateKey)}日目`}
                </p>
              </div>
              {[true, false].map((kept) => (
                <button
                  key={String(kept)}
                  type="button"
                  aria-pressed={current?.kept === kept}
                  onClick={() => answer(item, kept)}
                  className={`h-11 shrink-0 border-b px-1 text-sm transition-colors ${
                    current?.kept === kept
                      ? "border-zinc-100 text-zinc-50"
                      : "border-transparent text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {kept ? "守った" : "破った"}
                </button>
              ))}
            </div>
            {current?.kept === false && (
              <WrappingInput
                value={current.trigger}
                placeholder="何がきっかけだったか？"
                onChange={(trigger) => onChange({ ...value, [item.id]: { ...current, trigger } })}
                className="ml-4"
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
