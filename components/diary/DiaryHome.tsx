"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { dateKeyToUtcDate, dayOfMonth, isDateKey, weekdayJa } from "@/lib/date";
import { resolveForm } from "@/lib/diary/form-resolver";
import type { DayData, DiaryHomeData } from "@/lib/diary/types";
import { DiaryBodySkeleton } from "@/components/ui/Skeleton";
import { DiaryEditor } from "./DiaryEditor";
import { DiaryPane } from "./DiaryPane";
import { WeekStrip } from "./WeekStrip";
import {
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
  longTermGoal: string | null;
  longTermGoalDate: string | null;
};

/**
 * Home 本体。選択日は URL（?d=）で持つが、切り替えはサーバーへ問い合わせず、
 * 手元のストアにあるデータだけで描画する。前後の週は裏で先読みしておく。
 */
export function DiaryHome({ initial, longTermGoal, longTermGoalDate }: Props) {
  const stored = useSyncExternalStore(subscribe, getState, getServerState);
  // ストアへの反映（effect）を待たず、最初の描画からサーバーのデータを使う。
  const state = useMemo(() => mergeServerData(stored, initial), [stored, initial]);
  const meta = state.meta!;

  const d = useSearchParams().get("d");
  const selected = d && isDateKey(d) ? d : meta.today;
  const day = state.days[selected];

  useEffect(() => receive(initial), [initial]);
  useEffect(() => void loadAround(selected), [selected]);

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
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <h1 className="text-center text-xl font-bold tracking-tight">{prettyDate(selected)}</h1>
        <WeekStrip
          selectedKey={selected}
          todayKey={meta.today}
          entryDates={entryDates}
          onSelect={(key) => window.history.pushState(null, "", `/?d=${key}`)}
          onViewChange={(key) => void loadAround(key)}
        />
      </header>

      {longTermGoal && (
        <section className="relative overflow-hidden rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-500/15 via-zinc-900 to-zinc-900 px-6 py-6 shadow-lg shadow-amber-950/20">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold tracking-widest text-amber-300">目指す姿</span>
            {longTermGoalDate && (
              <span className="text-xs text-amber-200/70">〜 {longTermGoalDate}</span>
            )}
          </div>
          <p className="mt-3 whitespace-pre-line text-2xl font-semibold leading-relaxed text-zinc-50 md:text-3xl">
            {longTermGoal}
          </p>
        </section>
      )}

      <DiaryPane dateKey={selected}>
        {day ? (
          <DiaryEditor
            key={day.revision} // 別端末での編集を取り込んだら、エディタを新しい内容で作り直す
            dateKey={selected}
            form={form}
            initialRating={day.data?.rating ?? null}
            existing={day.data !== null}
            longTermGoal={longTermGoal}
            longTermGoalDate={longTermGoalDate}
          />
        ) : state.loadError ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <p className="text-sm text-zinc-500">日記を読み込めませんでした。</p>
            <button
              onClick={() => void loadAround(selected, { force: true })}
              className="rounded-full bg-zinc-100 px-6 py-2.5 text-sm font-medium text-zinc-900 hover:bg-white"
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
