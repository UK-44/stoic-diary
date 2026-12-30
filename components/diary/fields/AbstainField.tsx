"use client";

import Link from "next/link";
import { dayCount } from "@/lib/date";
import { countFrom } from "@/lib/diary/restart";
import {
  ABSTAIN_KINDS,
  abstainKind,
  type AbstainItem,
  type AbstainValue,
} from "@/lib/diary/types";
import { WrappingInput } from "./WrappingInput";

type Props = {
  dateKey: string;
  /** 2 日続けて未記入だったため、日数を 1 日目に戻した日 */
  restart: string | null;
  items: AbstainItem[];
  value: AbstainValue;
  onChange: (next: AbstainValue) => void;
};

/**
 * 習慣。決めた「やること」「やらないこと」を毎日並べ、1 つずつ「OK（守った）/ NG（破った）」で答える。
 * いつからの約束かを添え、約束する前の日には出さない（その日に答えがあれば残す）。
 * 答えていないものは未回答のまま残す（守ったことにしない）。破った日はきっかけを書く。
 */
export function AbstainField({ dateKey, restart, items, value, onChange }: Props) {
  if (items.length === 0) {
    return (
      <Link href="/settings/diary" className="py-2 text-[15px] text-zinc-500 hover:text-zinc-300">
        習慣を決める →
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
    onChange({
      ...value,
      [item.id]: {
        kind: abstainKind(item),
        name: item.name,
        kept,
        trigger: current?.trigger ?? "",
      },
    });
  };

  const renderList = (list: AbstainItem[]) => (
    <ul className="flex flex-col gap-3">
      {list.map((item) => {
        const current = value[item.id];
        const from = countFrom(item.since, restart);
        return (
          <li key={item.id} aria-label={item.name} className="flex flex-col">
            <div className="flex items-start gap-1.5">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] leading-7 wrap-anywhere">{item.name}</p>
                <p className="text-xs leading-5 text-zinc-500">
                  {item.since.replaceAll("-", "/")} から
                  {item.since <= dateKey &&
                    `・${from === item.since ? "" : "やり直し "}${dayCount(from, dateKey)}日目`}
                </p>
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
            {current?.kept === false && (
              <WrappingInput
                value={current.trigger}
                placeholder="何がきっかけだったか？"
                onChange={(trigger) => onChange({ ...value, [item.id]: { ...current, trigger } })}
                className="field mt-2 py-0"
              />
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="flex flex-col gap-6">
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
