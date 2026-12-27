/** 読み込み中のプレースホルダ。タップした瞬間に切り替え先の骨組みを見せるために使う。 */
function Bar({ className }: { className: string }) {
  return <div className={`animate-pulse bg-zinc-900 ${className}`} />;
}

/** 見出しだけ先に出し、中身を骨組みで埋めたページ。 */
export function PageSkeleton({ title, rows = 6 }: { title?: string; rows?: number }) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      {title ? (
        <h1 className="text-[17px]">{title}</h1>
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
    <div className="flex flex-col gap-11" aria-busy="true">
      <Bar className="h-13" />
      {["h-28", "h-40", "h-40"].map((h, i) => (
        <Bar key={i} className={h} />
      ))}
    </div>
  );
}

/** Home 全体（日付・週ストリップ・目指す姿・本文）。 */
export function DiaryHomeSkeleton() {
  return (
    <div className="flex flex-col" aria-busy="true">
      <div className="mb-3 flex flex-col gap-5">
        <Bar className="mx-auto h-6 w-32" />
        <Bar className="h-17" />
      </div>
      <div className="h-28 border-t border-zinc-800" />
      <DiaryBodySkeleton />
    </div>
  );
}
