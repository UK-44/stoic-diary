"use client";

import { useState, useSyncExternalStore } from "react";
import {
  emptyValueFor,
  normalizeValue,
  type RichTextConfig,
  type ComponentValue,
  type LabeledTextConfig,
  type LabeledTextValue,
  type CheckboxListConfig,
  type CheckboxListValue,
  type HabitValue,
  type ShingitaiConfig,
  type ShingitaiValue,
  type ResolvedComponent,
  type ResolvedForm,
} from "@/lib/diary/types";
import { editDay, getServerState, getState, subscribe, type SaveStatus } from "./diary-store";
import { RichTextEditor } from "./fields/RichTextEditor";
import { LabeledText } from "./fields/LabeledText";
import { FixedMessage } from "./fields/FixedMessage";
import { isRichTextEmpty } from "./fields/StaticRichText";
import { CheckboxList } from "./fields/CheckboxList";
import { HabitField } from "./fields/HabitField";
import { ShingitaiField } from "./fields/ShingitaiField";
import { AiReflectionButton } from "@/components/ai/AiReflectionButton";
import { buildDailyPrompt, type Goals } from "@/lib/ai/reflection";

type Props = {
  dateKey: string;
  form: ResolvedForm;
  initialRating: number | null;
  /** その日に既にエントリがあるか（未記入なら「日記を書く」から開始） */
  existing: boolean;
  /** AI振り返り用の目指す姿・長期目標 */
  goals: Goals;
};

const RATING_LABELS = ["", "悪い", "普通", "良い", "最高"];

export function DiaryEditor({
  dateKey,
  form,
  initialRating,
  existing,
  goals,
}: Props) {
  const [started, setStarted] = useState(existing);
  const [rating, setRating] = useState<number | null>(initialRating);
  const [values, setValues] = useState<Record<string, ComponentValue>>(() =>
    initValues(form.components),
  );
  // 保存はストアが受け持つ（日付やページを切り替えても、待機中の自動保存が失われない）。
  const status = useSyncExternalStore(
    subscribe,
    () => getState().status[dateKey] ?? "idle",
    () => getServerState().status[dateKey] ?? "idle",
  );

  function setValue(componentId: string, next: ComponentValue) {
    setValues((prev) => ({ ...prev, [componentId]: next }));
    editDay(dateKey, { values: { [componentId]: next } });
  }

  if (!started) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="text-sm text-zinc-500">この日の日記はまだありません。</p>
        <button
          onClick={() => {
            setStarted(true);
            editDay(dateKey, {}, { immediate: true });
          }}
          className="rounded-full bg-zinc-100 px-6 py-2.5 text-sm font-medium text-zinc-900 hover:bg-white"
        >
          日記を書く
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {/* コア: 総合評価（4 段階） */}
      <Field label="総合評価">
        <div className="flex gap-2">
          {[1, 2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => {
                const next = rating === n ? null : n;
                setRating(next);
                editDay(dateKey, { rating: next });
              }}
              className={`flex-1 rounded-lg border px-3 py-2 text-sm transition-colors ${rating === n
                ? "border-zinc-300 bg-zinc-200 text-zinc-900"
                : "border-zinc-800 text-zinc-300 hover:border-zinc-600"
                }`}
            >
              {RATING_LABELS[n]}
            </button>
          ))}
        </div>
      </Field>

      {/* 固定の項目（座右の銘 → 心技体 → メモ）に続けて、自由に追加した項目 */}
      {form.components
        .filter((c) => !(c.key === "motto" && isRichTextEmpty(c.message ?? "")))
        .map((c) => (
          <Field key={c.componentId} label={c.name}>
            {renderComponent(c, values[c.componentId], (next) => setValue(c.componentId, next))}
          </Field>
        ))}

      <SaveIndicator status={status} />

      {/* 最下部: 今日の入力内容と長期目標を ChatGPT に渡して振り返る */}
      <AiReflectionButton
        buildPrompt={() =>
          buildDailyPrompt({
            dateKey,
            ...goals,
            rating,
            items: form.components
              .filter((c) => c.type !== "FIXED_MESSAGE")
              .map((c) => ({ name: c.name, value: values[c.componentId] ?? null })),
          })
        }
      />
    </div>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  const text =
    status === "saving"
      ? "保存中…"
      : status === "saved"
        ? "保存済み"
        : status === "error"
          ? "保存に失敗しました"
          : "";
  return (
    <p className={`text-xs ${status === "error" ? "text-red-400" : "text-zinc-600"}`}>
      {text}
    </p>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
        {label}
      </h2>
      {children}
    </section>
  );
}

function renderComponent(
  c: ResolvedComponent,
  value: ComponentValue,
  onChange: (next: ComponentValue) => void,
) {
  switch (c.type) {
    case "FIXED_MESSAGE":
      return <FixedMessage message={c.message ?? ""} />;
    case "RICH_TEXT":
      return (
        <RichTextEditor
          value={(value as string) ?? ""}
          placeholder={(c.config as RichTextConfig).placeholder}
          onChange={onChange}
        />
      );
    case "LABELED_TEXT":
      return (
        <LabeledText
          groups={(c.config as LabeledTextConfig).groups ?? []}
          value={(value as LabeledTextValue) ?? {}}
          onChange={onChange}
        />
      );
    case "CHECKBOX_LIST":
      return (
        <CheckboxList
          value={(value as CheckboxListValue) ?? []}
          placeholder={(c.config as CheckboxListConfig).placeholder}
          onChange={onChange}
        />
      );
    case "HABIT":
      return (
        <HabitField
          value={(value as HabitValue) ?? {}}
          habits={c.habit ?? []}
          onChange={onChange}
        />
      );
    case "SHINGITAI":
      return (
        <ShingitaiField
          details={(c.config as ShingitaiConfig).details ?? {}}
          value={value as ShingitaiValue}
          onChange={onChange}
        />
      );
    default:
      return null;
  }
}

function initValues(components: ResolvedComponent[]): Record<string, ComponentValue> {
  const entries: [string, ComponentValue][] = [];
  for (const c of components) {
    if (c.type === "FIXED_MESSAGE") continue;
    const v =
      c.value !== null
        ? normalizeValue(c.type, c.value, c.config)
        : emptyValueFor(c.type, c.config);
    if (v !== null) entries.push([c.componentId, v]);
  }
  return Object.fromEntries(entries);
}
