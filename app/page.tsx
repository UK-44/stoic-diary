import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import {
  dateKeyToUtcDate,
  dateToKey,
  dayOfMonth,
  isDateKey,
  todayKey,
  weekdayJa,
  weekKeys,
} from "@/lib/date";
import { resolveFormForDate } from "@/lib/diary/form-resolver";
import { WeekStrip } from "@/components/diary/WeekStrip";
import { DiaryEditor } from "@/components/diary/DiaryEditor";
import { DiaryPane } from "@/components/diary/DiaryPane";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ d?: string }>;
}) {
  const user = await requireUser();
  const { d } = await searchParams;
  const today = todayKey();
  const selected = d && isDateKey(d) ? d : today;

  // 記入済み日（ストリップ用・全期間の日付のみ）、選択日のエントリ、フォームを並列取得。
  const [allEntries, selectedEntry, form] = await Promise.all([
    prisma.diaryEntry.findMany({ where: { userId: user.id }, select: { date: true } }),
    prisma.diaryEntry.findUnique({
      where: { userId_date: { userId: user.id, date: dateKeyToUtcDate(selected) } },
      select: { rating: true },
    }),
    resolveFormForDate(selected, user.id),
  ]);
  const entryDates = allEntries.map((e) => dateToKey(e.date));

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <h1 className="text-center text-xl font-bold tracking-tight">{prettyDate(selected)}</h1>
        <WeekStrip selectedKey={selected} todayKey={today} entryDates={entryDates} />
      </header>

      {user.longTermGoal && (
        <section className="relative overflow-hidden rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-500/15 via-zinc-900 to-zinc-900 px-6 py-6 shadow-lg shadow-amber-950/20">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold tracking-widest text-amber-300">目指す姿</span>
            {user.longTermGoalDate && (
              <span className="text-xs text-amber-200/70">
                〜 {dateToKey(user.longTermGoalDate)}
              </span>
            )}
          </div>
          <p className="mt-3 whitespace-pre-line text-2xl font-semibold leading-relaxed text-zinc-50 md:text-3xl">
            {user.longTermGoal}
          </p>
        </section>
      )}

      <DiaryPane dateKey={selected}>
        <DiaryEditor
          dateKey={selected}
          form={form}
          initialRating={selectedEntry?.rating ?? null}
          existing={selectedEntry !== null}
          longTermGoal={user.longTermGoal ?? null}
          longTermGoalDate={user.longTermGoalDate ? dateToKey(user.longTermGoalDate) : null}
        />
      </DiaryPane>
    </div>
  );
}

function prettyDate(key: string): string {
  const d = dateKeyToUtcDate(key);
  return `${d.getUTCMonth() + 1}月${dayOfMonth(key)}日 (${weekdayJa(key)})`;
}
