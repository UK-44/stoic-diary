"use client";

import {
  SHINGITAI_PARTS,
  type ShingitaiConfig,
  type ShingitaiEntry,
  type ShingitaiKey,
  type ShingitaiValue,
} from "@/lib/diary/types";
import { CheckboxList } from "./CheckboxList";
import { RichTextEditor } from "./RichTextEditor";
import { isRichTextEmpty } from "./StaticRichText";

type Props = {
  details: NonNullable<ShingitaiConfig["details"]>;
  value: ShingitaiValue;
  onChange: (next: ShingitaiValue) => void;
};

/**
 * 心技体。心・技・体ごとに「詳細 → 今日やること → 振り返り」を 1 枚にまとめる。
 * 構成と問いは固定。詳細の文面は DB（config.details）で管理し、画面からは変えない。
 */
export function ShingitaiField({ details, value, onChange }: Props) {
  const update = (key: ShingitaiKey, patch: Partial<ShingitaiEntry>) =>
    onChange({ ...value, [key]: { ...value[key], ...patch } });

  return (
    <div className="flex flex-col gap-4">
      {SHINGITAI_PARTS.map(({ key, label, question }) => {
        const detail = details[key] ?? "";
        return (
          <section
            key={key}
            aria-label={label}
            className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4"
          >
            <div className="flex items-start gap-3">
              <h3 className="shrink-0 text-2xl font-bold leading-tight text-zinc-100">{label}</h3>
              {!isRichTextEmpty(detail) && (
                <div className="min-w-0 flex-1 border-l-2 border-zinc-600 pl-3 text-zinc-400">
                  <RichTextEditor value={detail} editable={false} />
                </div>
              )}
            </div>
            <Block label="今日やること">
              <CheckboxList
                value={value[key].todos}
                placeholder="やることを追加"
                addOnBlur
                onChange={(todos) => update(key, { todos })}
              />
            </Block>
            <Block label="振り返り">
              <RichTextEditor
                value={value[key].reflection}
                placeholder={question}
                onChange={(reflection) => update(key, { reflection })}
              />
            </Block>
          </section>
        );
      })}
    </div>
  );
}

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      {children}
    </div>
  );
}
