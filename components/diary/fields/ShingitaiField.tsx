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
    <div className="flex flex-col gap-3">
      {SHINGITAI_PARTS.map(({ key, label, question }) => {
        const detail = details[key] ?? "";
        return (
          <section
            key={key}
            aria-label={label}
            className="panel flex flex-col gap-3"
          >
            <div className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-3.5">
              <h3 className="text-xl leading-7 text-zinc-50">{label}</h3>
              {!isRichTextEmpty(detail) && (
                <div className="calm calm-detail">
                  <RichTextEditor value={detail} editable={false} />
                </div>
              )}
            </div>
            <div className="flex flex-col">
              <CheckboxList
                value={value[key].todos}
                placeholder="やることを追加"
                addOnBlur
                onChange={(todos) => update(key, { todos })}
              />
              {/* 振り返りは一段明るい面に置き、「やること」と見分けられるようにする */}
              <div className="field mt-2">
                <RichTextEditor
                  value={value[key].reflection}
                  placeholder={question}
                  bullet
                  onChange={(reflection) => update(key, { reflection })}
                />
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
