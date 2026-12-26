"use client";

import { useEffect, useRef, useState } from "react";
import { savePeriodReview } from "@/lib/review/actions";
import { RichTextEditor } from "@/components/diary/fields/RichTextEditor";
import type { PeriodType } from "@/lib/generated/prisma/enums";

export type ReviewFields = {
  goal: string;
  wentWell: string;
  couldImprove: string;
  nextActions: string;
};

type SaveStatus = "idle" | "saving" | "saved" | "error";

/** まだ保存が終わっていない入力。保存前にページを離れて戻っても消えないよう保持する。 */
const drafts = new Map<string, ReviewFields>();

export function PeriodReflection({
  periodType,
  periodStart,
  initial,
}: {
  periodType: PeriodType;
  periodStart: string;
  initial: ReviewFields;
}) {
  const draftKey = `${periodType}:${periodStart}`;
  const [fields, setFields] = useState<ReviewFields>(() => drafts.get(draftKey) ?? initial);
  const [status, setStatus] = useState<SaveStatus>("idle");

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const goalLabel = periodType === "WEEK" ? "週間目標" : "月間目標";

  async function save() {
    timer.current = null;
    const draft = drafts.get(draftKey);
    if (!draft) return;
    setStatus("saving");
    const r = await savePeriodReview({ periodType, periodStart, ...draft }).catch(() => null);
    if (r?.ok && drafts.get(draftKey) === draft) drafts.delete(draftKey);
    setStatus(r?.ok ? "saved" : "error");
  }

  // 自動保存を待たずにページや期間を切り替えたら、その場で保存する。
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      void saveRef.current();
    },
    [],
  );

  // 変更があれば 800ms デバウンスで自動保存する。
  function set(key: keyof ReviewFields, value: string) {
    const next = { ...(drafts.get(draftKey) ?? fields), [key]: value };
    drafts.set(draftKey, next);
    setFields(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveRef.current(), 800);
  }

  return (
    <div className="flex flex-col gap-4">
      <Block label={goalLabel}>
        <Field
          value={fields.goal}
          placeholder={`この${periodType === "WEEK" ? "週" : "月"}の目標`}
          onChange={(html) => set("goal", html)}
        />
      </Block>
      <Block label="うまくできたこと">
        <Field value={fields.wentWell} onChange={(html) => set("wentWell", html)} />
      </Block>
      <Block label="もっと改善できたこと">
        <Field value={fields.couldImprove} onChange={(html) => set("couldImprove", html)} />
      </Block>
      <Block label="次のサイクルで取り組むこと">
        <Field value={fields.nextActions} onChange={(html) => set("nextActions", html)} />
      </Block>

      <SaveIndicator status={status} />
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

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold uppercase tracking-wide text-zinc-400">{label}</label>
      {children}
    </div>
  );
}

/** review 各項目のリッチテキスト入力（diary と同じ TipTap エディタ・HTML 保存）。 */
function Field({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder?: string;
  onChange: (html: string) => void;
}) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 focus-within:border-zinc-500">
      <RichTextEditor value={value} placeholder={placeholder} onChange={onChange} />
    </div>
  );
}
