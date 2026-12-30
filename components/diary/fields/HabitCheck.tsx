"use client";

import { useState, useTransition } from "react";
import { answerHabitCheck } from "@/lib/settings/actions";

/** OK が 66 日になった習慣に、身についたかを問う。 */
export function HabitCheck({ itemId, count }: { itemId: string; count: number }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const answer = (value: "formed" | "notYet") => {
    setError(null);
    startTransition(async () => {
      const r = await answerHabitCheck(itemId, value).catch(() => null);
      if (!r?.ok) setError(r?.error ?? "保存に失敗しました");
    });
  };

  return (
    <div className="field mt-2 flex flex-col gap-3 py-4">
      <p className="text-[15px] leading-7">{count}日目。考えなくてもできるようになったか？</p>
      <div className="flex gap-2">
        <button type="button" disabled={isPending} onClick={() => answer("formed")} className="btn">
          はい
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => answer("notYet")}
          className="btn-quiet"
        >
          まだ
        </button>
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
