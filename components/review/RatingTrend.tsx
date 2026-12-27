import { dayOfMonth } from "@/lib/date";

type Cell = { key: string; rating: number | null };

// 評価は色ではなく棒の高さで表す。
const RATING_BAR = [
  "h-px bg-zinc-700", // 0 / null
  "h-2 bg-zinc-500", // 1 悪い
  "h-5 bg-zinc-500", // 2 普通
  "h-8 bg-zinc-300", // 3 良い
  "h-11 bg-zinc-100", // 4 最高
];

/** 期間内の総合評価の推移。 */
export function RatingTrend({ cells }: { cells: Cell[] }) {
  return (
    <div className="flex items-end gap-1 overflow-x-auto">
      {cells.map((c) => (
        <div key={c.key} className="flex shrink-0 flex-col items-center gap-1">
          <div
            title={`${c.key}${c.rating ? `: ${c.rating}` : ""}`}
            className={`w-3 ${RATING_BAR[c.rating ?? 0]}`}
          />
          <span className="text-[9px] text-zinc-600">{dayOfMonth(c.key)}</span>
        </div>
      ))}
    </div>
  );
}
