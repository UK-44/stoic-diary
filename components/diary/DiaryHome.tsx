"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { dateKeyToUtcDate, dayOfMonth, isDateKey, weekdayJa } from "@/lib/date";
import { resolveForm } from "@/lib/diary/form-resolver";
import type { Goals } from "@/lib/ai/reflection";
import type { DayData, DiaryHomeData } from "@/lib/diary/types";
import { DiaryBodySkeleton } from "@/components/ui/Skeleton";
import { DiaryEditor } from "./DiaryEditor";
import { DiaryPane } from "./DiaryPane";
import { EvaluationCard } from "./EvaluationCard";
import { WeekStrip } from "./WeekStrip";
import {
  clearJustEvaluated,
  flushSaves,
  getServerState,
  getState,
  loadAround,
  mergeServerData,
  receive,
  revalidate,
  subscribe,
} from "./diary-store";

type Props = {
  /** サーバーで読み込んだ、選択日を含む週のデータ */
  initial: DiaryHomeData;
  goals: Goals;
};

/**
 * Home 本体。選択日は URL（?d=）で持つが、切り替えはサーバーへ問い合わせず、
 * 手元のストアにあるデータだけで描画する。前後の週は裏で先読みしておく。
 */
export function DiaryHome({ initial, goals }: Props) {
  const stored = useSyncExternalStore(subscribe, getState, getServerState);
  // ストアへの反映（effect）を待たず、最初の描画からサーバーのデータを使う。
  const state = useMemo(() => mergeServerData(stored, initial), [stored, initial]);
  const meta = state.meta!;

  const d = useSearchParams().get("d");
  const selected = d && isDateKey(d) ? d : meta.today;
  const day = state.days[selected];
  const evaluation = day?.data?.evaluation;

  useEffect(() => receive(initial), [initial]);
  useEffect(() => void loadAround(selected), [selected]);
  useEffect(() => clearJustEvaluated, [selected]);

  useEffect(() => {
    // 別のページから戻ってきたとき・アプリを開き直したときに、裏で最新化する。
    revalidate(selected);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") revalidate(selected);
      else flushSaves();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", flushSaves);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", flushSaves);
    };
  }, [selected]);

  const days = useMemo(() => {
    const out: Record<string, DayData | null> = {};
    for (const [key, s] of Object.entries(state.days)) out[key] = s.data;
    return out;
  }, [state.days]);
  const entryDates = useMemo(
    () => [
      ...meta.entryDates.filter((key) => !(key in days)),
      ...Object.keys(days).filter((key) => days[key] !== null),
    ],
    [meta.entryDates, days],
  );
  const form = useMemo(() => resolveForm(meta, days, selected), [meta, days, selected]);

  return (
    <div className="flex flex-col">
      <p className="mb-6 text-center text-[15px] leading-7 tracking-wide text-zinc-300">
        もし、俺が俺自身を100%コントロールできたら
        <br />
        どんな人生を送れる？
      </p>
      <header className="mb-3 flex flex-col gap-5">
        <h1 className="text-center text-xl">{prettyDate(selected)}</h1>
        <WeekStrip
          selectedKey={selected}
          todayKey={meta.today}
          entryDates={entryDates}
          onSelect={(key) => window.history.pushState(null, "", `/?d=${key}`)}
          onViewChange={(key) => void loadAround(key)}
        />
      </header>

      {evaluation && (
        <EvaluationCard
          key={`${selected}:${evaluation.evaluatedAt}`} // 評価し直したら開閉も最初の状態に戻す
          evaluation={evaluation}
          defaultOpen={state.justEvaluated === selected}
        />
      )}

      {(goals.aspiration || goals.longTermGoal) && (
        <div className="flex min-h-28 flex-col justify-center gap-6 px-4 pb-8 pt-5">
          {goals.aspiration && (
            <section>
              <h2 className="mb-1 text-xs text-zinc-500">目指す姿</h2>
              <p className="whitespace-pre-line text-[22px] leading-9 tracking-widest text-zinc-50">
                {goals.aspiration}
              </p>
            </section>
          )}
          {goals.longTermGoal && (
            <section>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-xs text-zinc-500">
                <h2>長期目標</h2>
                {goals.longTermGoalDate && <span>〜 {goals.longTermGoalDate}</span>}
              </div>
              <p className="whitespace-pre-line text-[15px] leading-7">{goals.longTermGoal}</p>
            </section>
          )}
        </div>
      )}

      <DiaryPane dateKey={selected}>
        {day ? (
          <DiaryEditor
            key={day.revision} // 別端末での編集を取り込んだら、エディタを新しい内容で作り直す
            dateKey={selected}
            form={form}
            existing={day.data !== null}
          />
        ) : state.loadError ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <p className="text-sm text-zinc-500">日記を読み込めませんでした。</p>
            <button
              onClick={() => void loadAround(selected, { force: true })}
              className="btn"
            >
              再読み込み
            </button>
          </div>
        ) : (
          <DiaryBodySkeleton />
        )}
      </DiaryPane>
    </div>
  );
}

function prettyDate(key: string): string {
  const d = dateKeyToUtcDate(key);
  return `${d.getUTCMonth() + 1}月${dayOfMonth(key)}日 (${weekdayJa(key)})`;
}
