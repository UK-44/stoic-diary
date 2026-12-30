"use client";

import { useState } from "react";
import type { CheckboxListValue } from "@/lib/diary/types";
import { WrappingInput } from "./WrappingInput";

type Props = {
  value: CheckboxListValue;
  placeholder?: string;
  /** 追加欄から離れた時にも、入力途中の項目を追加する（Enter を押し忘れても消えない）。 */
  addOnBlur?: boolean;
  onChange: (next: CheckboxListValue) => void;
};

/**
 * 毎日その場で項目を追加・チェックする ToDo 型のチェックボックスリスト。
 * 値は [{ text, checked }] の配列。マスタ側に固定項目は持たない。
 */
export function CheckboxList({ value, placeholder, addOnBlur, onChange }: Props) {
  const items = value ?? [];
  const [draft, setDraft] = useState("");

  const toggle = (i: number) =>
    onChange(items.map((it, idx) => (idx === i ? { ...it, checked: !it.checked } : it)));

  const edit = (i: number, text: string) =>
    onChange(items.map((it, idx) => (idx === i ? { ...it, text } : it)));

  const remove = (i: number) => onChange(items.filter((_, idx) => idx !== i));

  const add = () => {
    const text = draft.trim();
    if (text === "") return;
    onChange([...items, { text, checked: false }]);
    setDraft("");
  };

  return (
    <div className="flex flex-col">
      {items.map((it, i) => (
        <div key={i} className="flex items-start gap-3.5">
          <input
            type="checkbox"
            aria-label={it.text}
            checked={it.checked}
            onChange={() => toggle(i)}
            className="check mt-3!"
          />
          <WrappingInput
            value={it.text}
            onChange={(text) => edit(i, text)}
            className={`flex-1 ${it.checked ? "text-zinc-500" : ""}`}
          />
          <button
            type="button"
            onClick={() => remove(i)}
            aria-label="削除"
            className="-mr-2 flex size-11 shrink-0 items-center justify-center text-xs text-zinc-600 hover:text-zinc-300"
          >
            ✕
          </button>
        </div>
      ))}
      <WrappingInput
        value={draft}
        onChange={setDraft}
        onBlur={addOnBlur ? add : undefined}
        onEnter={add}
        placeholder={placeholder ?? "項目を追加"}
        className="ml-[2.125rem]"
      />
    </div>
  );
}
