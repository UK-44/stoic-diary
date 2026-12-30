import { dayOfMonth } from "@/lib/date";

type Cell = { key: string; rating: number | null };

// 評価は色ではなく棒の高さで表す。
const RATING_BAR = [
  "h-1 bg-zinc-700", // 0 / null
  "h-2 bg-zinc-500", // 1
  "h-4 bg-zinc-500", // 2
  "h-6 bg-zinc-300", // 3
  "h-9 bg-zinc-300", // 4
  "h-12 bg-zinc-100", // 5
];

/** 期間内の AI 評価（5 段階）の推移。 */
export function RatingTrend({ cells }: { cells: Cell[] }) {
  return (
    <div className="flex items-end gap-1 overflow-x-auto">
      {cells.map((c) => (
        <div key={c.key} className="flex shrink-0 flex-col items-center gap-1">
          <div
            title={`${c.key}${c.rating ? `: ${c.rating}` : ""}`}
            className={`w-3 rounded-sm ${RATING_BAR[c.rating ?? 0]}`}
          />
          <span className="text-[10px] text-zinc-500">{dayOfMonth(c.key)}</span>
        </div>
      ))}
    </div>
  );
}
