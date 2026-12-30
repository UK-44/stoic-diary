"use client";

import { habitsOn } from "@/lib/diary/progress";
import { useState, useSyncExternalStore } from "react";
import {
  emptyValueFor,
  normalizeValue,
  type AbstainConfig,
  type AbstainValue,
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
import { AbstainField } from "./fields/AbstainField";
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
          className="btn"
        >
          日記を書く
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {/* コア: 総合評価（4 段階） */}
      <section aria-label="総合評価" className="mb-10 flex gap-1.5">
        {[1, 2, 3, 4].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => {
              const next = rating === n ? null : n;
              setRating(next);
              editDay(dateKey, { rating: next });
            }}
            aria-pressed={rating === n}
            className="choice h-13 flex-1"
          >
            {RATING_LABELS[n]}
          </button>
        ))}
      </section>

      {/* 固定の項目（座右の銘 → 習慣 → メモ）に続けて、自由に追加した項目 */}
      {form.components
        .filter((c) => !(c.key === "motto" && isRichTextEmpty(c.message ?? "")))
        .map((c) => (
          <Field
            key={c.componentId}
            label={c.name}
            componentKey={c.key}
            aside={c.type === "ABSTAIN" && answeredCount(c, values[c.componentId], dateKey)}
          >
            {renderComponent(c, dateKey, values[c.componentId], (next) =>
              setValue(c.componentId, next),
            )}
          </Field>
        ))}

      <div className="mb-4 min-h-4">
        <SaveIndicator status={status} />
      </div>

      {/* 最下部: 今日の入力内容と長期目標を Claude に渡して振り返る */}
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

/** 座右の銘は見れば分かるので見出しを出さない。習慣とメモは大きめの見出しで示す。 */
function Field({
  label,
  componentKey,
  aside,
  children,
}: {
  label: string;
  componentKey: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (componentKey === "motto") {
    return (
      <section aria-label={label} className="mb-10 px-4">
        {children}
      </section>
    );
  }
  // 以前使っていた心技体（記録のある日にだけ出る）は、心・技・体それぞれが 1 枚の面になる。
  if (componentKey === "shingitai") return <section aria-label={label} className="mb-3">{children}</section>;
  // 習慣は 1 件ずつが面になるので、全体は面で囲まない。
  if (componentKey === "abstain") {
    return (
      <section aria-label={label} className="mb-6 flex flex-col gap-3">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-xl leading-7 text-zinc-50">{label}</h2>
          <span className="text-sm tabular-nums text-zinc-400">{aside}</span>
        </div>
        {children}
      </section>
    );
  }
  if (componentKey === "memo") {
    return (
      <section
        aria-label={label}
        className="panel mb-3 flex flex-col gap-3 pb-5"
      >
        <h2 className="text-xl leading-7 text-zinc-50">{label}</h2>
        {children}
      </section>
    );
  }
  return (
    <section aria-label={label} className="panel mb-3 flex flex-col gap-3 pb-5">
      <h2 className="text-xs text-zinc-500">{label}</h2>
      {children}
    </section>
  );
}

/** その日の習慣のうち、答えた数（例: 5 / 8）。 */
function answeredCount(c: ResolvedComponent, value: ComponentValue, dateKey: string) {
  const answers = (value as AbstainValue) ?? {};
  const shown = habitsOn((c.config as AbstainConfig).items ?? [], answers, dateKey);
  return shown.length > 0 && `${shown.filter((it) => answers[it.id]).length} / ${shown.length}`;
}

function renderComponent(
  c: ResolvedComponent,
  dateKey: string,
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
          placeholder={
            (c.config as RichTextConfig).placeholder ??
            (c.key === "memo" ? "今日を振り返る" : undefined)
          }
          bullet={c.key === "memo"}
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
    case "ABSTAIN":
      return (
        <AbstainField
          dateKey={dateKey}
          progress={c.progress ?? {}}
          items={(c.config as AbstainConfig).items ?? []}
          value={(value as AbstainValue) ?? {}}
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
