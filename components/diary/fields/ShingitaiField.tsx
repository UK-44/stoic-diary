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
 * 心技体。心・技・体ごとに「詳細 → 振り返り」を 1 枚にまとめる。
 * 使うのをやめた項目で、記録のある日にだけ出る。毎日やることは「習慣」、振り返りは「メモ」で扱う。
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
              {value[key].todos.length > 0 && (
                <div className="mb-2">
                  <CheckboxList
                    value={value[key].todos}
                    hideAdd
                    onChange={(todos) => update(key, { todos })}
                  />
                </div>
              )}
              <div className="field">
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
