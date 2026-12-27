"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { dayOfMonth, shiftDateKey, weekdayJa, weekKeys } from "@/lib/date";

type Props = {
  selectedKey: string;
  todayKey: string;
  /** 記入済みの日付 key（全期間） */
  entryDates: string[];
  /** 日付が選ばれたとき */
  onSelect: (key: string) => void;
  /** 表示する週が変わったとき（その週のデータの先読み用） */
  onViewChange?: (key: string) => void;
};

// タッチ操作ではスワイプで切り替えるので、読み上げ用にだけ残す。
const ARROW = "px-1 text-zinc-500 hover:text-zinc-100 pointer-coarse:sr-only";

/**
 * 週の日付ストリップ。左右スワイプ / 横スクロール / ‹ › で週単位に切替できる
 * （週送りも日付の選択もクライアント側で即時に行う）。
 */
export function WeekStrip({ selectedKey, todayKey, entryDates, onSelect, onViewChange }: Props) {
  // 表示中の週（選択日とは独立に動かせる）と、切替方向（本文と連動したスライド用）。
  const [viewDate, setViewDate] = useState(selectedKey);
  const [dir, setDir] = useState(0); // 1=翌週(右から) / -1=前週(左から)
  useEffect(() => {
    setViewDate(selectedKey);
    setDir(0);
  }, [selectedKey]);

  const entrySet = useMemo(() => new Set(entryDates), [entryDates]);
  const days = weekKeys(viewDate);

  const touchX = useRef<number | null>(null);
  const wheelLock = useRef(false);

  const changeWeek = (d: number) => {
    const next = shiftDateKey(viewDate, d * 7);
    setDir(d);
    setViewDate(next);
    onViewChange?.(next);
  };

  function onTouchStart(e: React.TouchEvent) {
    touchX.current = e.touches[0].clientX;
  }
  function onTouchEnd(e: React.TouchEvent) {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    if (Math.abs(dx) > 40) changeWeek(dx < 0 ? 1 : -1); // 左スワイプ→翌週
    touchX.current = null;
  }
  function onWheel(e: React.WheelEvent) {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 24) {
      if (wheelLock.current) return;
      wheelLock.current = true;
      changeWeek(e.deltaX > 0 ? 1 : -1);
      setTimeout(() => (wheelLock.current = false), 280);
    }
  }

  return (
    <div
      className="flex select-none items-center gap-1"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onWheel={onWheel}
    >
      <button
        onClick={() => changeWeek(-1)}
        aria-label="前の週"
        className={ARROW}
      >
        ‹
      </button>
      <div
        key={viewDate}
        className={`grid flex-1 grid-cols-7 ${
          dir > 0 ? "slide-in-right" : dir < 0 ? "slide-in-left" : ""
        }`}
      >
        {days.map((key) => {
          const selected = key === selectedKey;
          const isToday = key === todayKey;
          const hasEntry = entrySet.has(key);
          return (
            <Link
              key={key}
              href={`/?d=${key}`}
              scroll={false}
              prefetch={false}
              onClick={(e) => {
                // 別タブで開く操作（⌘/Ctrl+クリックなど）は通常のリンクとして扱う。
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onSelect(key);
              }}
              aria-current={selected ? "date" : undefined}
              data-today={isToday || undefined}
              data-has-entry={hasEntry || undefined}
              className={`flex h-17 flex-col items-center justify-center gap-1.5 border-t text-center transition-colors ${
                selected
                  ? "border-zinc-100 text-zinc-50"
                  : `border-transparent hover:text-zinc-50 ${isToday ? "text-zinc-100" : "text-zinc-400"}`
              }`}
            >
              <span className="text-[11px] text-zinc-500">{weekdayJa(key)}</span>
              <span className="text-[15px]">{dayOfMonth(key)}</span>
              <span className={`h-0.5 w-3 ${hasEntry ? "bg-zinc-500" : "bg-transparent"}`} />
            </Link>
          );
        })}
      </div>
      <button
        onClick={() => changeWeek(1)}
        aria-label="次の週"
        className={ARROW}
      >
        ›
      </button>
    </div>
  );
}
