"use client";

import { useEffect, useRef, useState } from "react";

type Row = { top: number; height: number }; // ページ上端からの位置
type Drag = { from: number; to: number; dy: number; shift: number };

/** 画面の端からこの距離に入ったら、その方向へスクロールする（下はタブバーの分だけ広く取る）。 */
const EDGE = { top: 80, bottom: 150 };
const SCROLL_PER_FRAME = 9;

/** from を dy だけ動かしたときに入る位置。隣の行の中央を越えたら入れ替える。 */
export function dropIndex(rows: Row[], from: number, dy: number): number {
  const top = rows[from].top + dy;
  const bottom = top + rows[from].height;
  const middle = (r: Row) => r.top + r.height / 2;
  const above = rows.findIndex((r, i) => i < from && top < middle(r));
  if (above !== -1) return above;
  return rows.findLastIndex((r, i) => i === from || (i > from && bottom > middle(r)));
}

type Props<T> = {
  items: T[];
  /** つまみの読み上げ名 */
  handleLabel: string;
  onMove: (from: number, to: number) => void;
  children: (item: T, handle: React.ReactNode) => React.ReactNode;
};

/**
 * つまみを持って並べ替えられる一覧。ブラウザ標準のドラッグは iPhone の指では動かないため、
 * ポインタの動きから自前で動かす。動かしている間は見た目だけずらし、離したときに順番を変える
 * （途中で要素を入れ替えると、指の追跡が切れるため）。
 */
export function SortableList<T extends { id: string }>({
  items,
  handleLabel,
  onMove,
  children,
}: Props<T>) {
  const list = useRef<HTMLDivElement>(null);
  const cancel = useRef<(() => void) | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const start = (e: React.PointerEvent<HTMLButtonElement>, from: number) => {
    if (e.button !== 0 || cancel.current || items.length < 2) return;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);

    const rows = Array.from(list.current!.children, (el): Row => {
      const r = el.getBoundingClientRect();
      return { top: r.top + window.scrollY, height: r.height };
    });
    const own = rows[from];
    const last = rows[rows.length - 1];
    const shift = own.height + rows[1].top - (rows[0].top + rows[0].height); // 行の間隔も含める
    const startY = e.clientY + window.scrollY;
    let y = e.clientY;
    let to = from;
    let frame = 0;

    const min = rows[0].top - own.top;
    const max = last.top + last.height - (own.top + own.height);
    let dy = 0;
    const update = () => {
      dy = Math.min(max, Math.max(min, y + window.scrollY - startY));
      to = dropIndex(rows, from, dy);
      setDrag({ from, to, dy, shift });
    };
    const scroll = () => {
      // 一覧の端まで動かしたら、それ以上はスクロールしない。
      const up = y < EDGE.top && dy > min;
      const down = y > window.innerHeight - EDGE.bottom && dy < max;
      const direction = up ? -1 : down ? 1 : 0;
      const before = window.scrollY;
      if (direction !== 0) window.scrollBy(0, direction * SCROLL_PER_FRAME);
      if (window.scrollY !== before) update();
      frame = requestAnimationFrame(scroll);
    };

    const listeners = new AbortController();
    const finish = () => {
      listeners.abort();
      cancelAnimationFrame(frame);
      cancel.current = null;
      setDrag(null);
    };
    const on = (
      type: "pointermove" | "pointerup" | "pointercancel",
      fn: (e: PointerEvent) => void,
    ) => handle.addEventListener(type, fn, { signal: listeners.signal });
    on("pointermove", (ev) => {
      y = ev.clientY;
      update();
    });
    on("pointerup", () => {
      finish();
      if (to !== from) onMove(from, to);
    });
    on("pointercancel", finish);
    cancel.current = finish;
    update();
    frame = requestAnimationFrame(scroll);
  };

  const offset = (i: number): number => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (i > drag.from && i <= drag.to) return -drag.shift;
    if (i < drag.from && i >= drag.to) return drag.shift;
    return 0;
  };

  return (
    <div ref={list} className="flex flex-col gap-2">
      {items.map((item, i) => {
        const dragging = drag?.from === i;
        return (
          <div
            key={item.id}
            style={drag ? { transform: `translateY(${offset(i)}px)` } : undefined}
            className={
              dragging
                ? "relative z-10 rounded-lg bg-zinc-900 opacity-90 shadow-lg shadow-black/60"
                : drag
                  ? "transition-transform duration-150"
                  : ""
            }
          >
            {children(
              item,
              <button
                type="button"
                aria-label={handleLabel}
                title="ドラッグで並べ替え（↑↓キーでも可）"
                onPointerDown={(e) => start(e, i)}
                onKeyDown={(e) => {
                  const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : i;
                  if (to === i || to < 0 || to >= items.length) return;
                  e.preventDefault();
                  onMove(i, to);
                }}
                className="flex size-11 cursor-grab touch-none select-none items-center justify-center text-lg text-zinc-400 [-webkit-touch-callout:none] hover:text-zinc-100 active:cursor-grabbing"
              >
                ⠿
              </button>,
            )}
          </div>
        );
      })}
    </div>
  );
}
