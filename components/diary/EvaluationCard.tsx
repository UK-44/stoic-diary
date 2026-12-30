"use client";

import { useId, useState } from "react";
import { MAX_SCORE, scoreLabel } from "@/lib/diary/evaluation";
import type { DayEvaluation } from "@/lib/diary/types";

/** AI によるその日の評価。点・一言・明日やることを常に見せ、講評は押したときに開く（点を付けない日は最初から開く）。 */
export function EvaluationCard({
  evaluation: { score, headline, review, nextAction, stale },
  defaultOpen,
}: {
  evaluation: DayEvaluation;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen || score === null);
  const reviewId = useId();

  return (
    <section aria-label="AI評価" className="panel mb-3 mt-2 flex flex-col gap-4">
      {score !== null && (
        <div className="flex items-center gap-3">
          <span className="text-4xl leading-none tabular-nums text-zinc-50">{score}</span>
          <div className="flex flex-1 flex-col gap-2">
            <span className="text-[15px] leading-none text-zinc-50">{scoreLabel(score)}</span>
            <span aria-hidden className="flex gap-1">
              {Array.from({ length: MAX_SCORE }, (_, i) => (
                <span
                  key={i}
                  className={`h-1.5 flex-1 rounded-full ${i < score ? "bg-zinc-100" : "bg-zinc-700"}`}
                />
              ))}
            </span>
          </div>
        </div>
      )}

      <p className="text-[17px] leading-7 text-zinc-50">{headline}</p>
      <p className="text-[15px] leading-7">
        {score !== null && <span className="mr-2 text-xs text-zinc-500">明日</span>}
        {nextAction}
      </p>

      {open && (
        <p id={reviewId} className="whitespace-pre-line text-[15px] leading-7 text-zinc-300">
          {review}
        </p>
      )}
      <div className="-my-2 flex items-center justify-between gap-3 text-xs text-zinc-500">
        <span>{stale && "評価のあとに変更あり"}</span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={reviewId}
          onClick={() => setOpen(!open)}
          className="-mr-2 p-2 text-zinc-400 hover:text-zinc-100"
        >
          {open ? "講評を閉じる" : "講評を読む"}
        </button>
      </div>
    </section>
  );
}
