/** 読み込み中のプレースホルダ。タップした瞬間に切り替え先の骨組みを見せるために使う。 */
function Bar({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-lg bg-zinc-900 ${className}`} />;
}

/** 見出しだけ先に出し、中身を骨組みで埋めたページ。 */
export function PageSkeleton({ title, rows = 6 }: { title?: string; rows?: number }) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      {title ? (
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
      ) : (
        <Bar className="h-7 w-32" />
      )}
      <div className="flex flex-col gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <Bar key={i} className="h-14" />
        ))}
      </div>
    </div>
  );
}

/** 日記の本文部分。 */
export function DiaryBodySkeleton() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true">
      {["h-10", "h-24", "h-24", "h-24"].map((h, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Bar className="h-4 w-24" />
          <Bar className={h} />
        </div>
      ))}
    </div>
  );
}

/** Home 全体（日付・週ストリップ・本文）。 */
export function DiaryHomeSkeleton() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true">
      <div className="flex flex-col gap-4">
        <Bar className="mx-auto h-7 w-36" />
        <Bar className="h-[4.25rem]" />
      </div>
      <DiaryBodySkeleton />
    </div>
  );
}
