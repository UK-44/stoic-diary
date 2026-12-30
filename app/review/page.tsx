import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser, requireUserId } from "@/lib/auth";
import {
  addMonths,
  dateKeyToUtcDate,
  dateToKey,
  dayOfMonth,
  isDateKey,
  monthKeys,
  monthLabel,
  monthStartKey,
  shiftDateKey,
  todayKey,
  weekKeys,
} from "@/lib/date";
import { RatingTrend } from "@/components/review/RatingTrend";
import { PeriodReflection } from "@/components/review/PeriodReflection";
import { AiReflectionButton } from "@/components/ai/AiReflectionButton";
import { HabitRecord, type HabitNote } from "@/components/review/HabitRecord";
import { MAX_SCORE, scoreLabel } from "@/lib/diary/evaluation";
import { buildPeriodPrompt } from "@/lib/ai/reflection";
import {
  FIRST_TRACKED_DAY,
  groupAnswers,
  habitProgress,
  isActive,
} from "@/lib/diary/progress";
import {
  previewFromValues,
  HABIT_TARGET_DAYS,
  isAbstainValue,
  type AbstainConfig,
  type HabitConfig,
  type HabitValue,
} from "@/lib/diary/types";
import type { PeriodType } from "@/lib/generated/prisma/enums";

export const dynamic = "force-dynamic";

/** AI 評価にする前に自分で付けていた評価（4 段階）。平均や推移には混ぜず、日記の一覧にだけ残す。 */
const SELF_RATING_LABELS = ["", "悪い", "普通", "良い", "最高"];

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; start?: string }>;
}) {
  const userId = await requireUserId();
  const { period: p, start: s } = await searchParams;
  const periodType: PeriodType = p === "month" ? "MONTH" : "WEEK";
  const today = todayKey();

  // 期間の開始日（週=日曜 / 月=1日）。
  const defaultStart =
    periodType === "WEEK" ? weekKeys(today)[0] : monthStartKey(today);
  const start = s && isDateKey(s) ? s : defaultStart;

  const days = periodType === "WEEK" ? weekKeys(start) : monthKeys(start);
  const from = days[0];
  const to = days[days.length - 1];

  // DB 往復を直列に重ねないよう、必要なデータはすべて 1 回の並列取得で揃える。
  // リレーションの include も往復が増えるので使わず、entryId で突き合わせる。
  const period = { gte: dateKeyToUtcDate(from), lte: dateKeyToUtcDate(to) };
  const [
    user,
    periodEntries,
    review,
    habitComponents,
    values,
    answeredEntries,
    evaluations,
  ] = await Promise.all([
    requireUser(),
    prisma.diaryEntry.findMany({
      where: { userId, date: period },
      orderBy: { date: "desc" },
      select: { id: true, date: true, rating: true },
    }),
    prisma.periodReview.findUnique({
      where: {
        userId_periodType_periodStart: {
          userId,
          periodType,
          periodStart: dateKeyToUtcDate(start),
        },
      },
    }),
    prisma.diaryComponent.findMany({
      where: { userId, type: { in: ["HABIT", "ABSTAIN"] } },
      orderBy: { order: "asc" },
    }),
    // この期間の全項目の値（プレビュー用）と、全期間の習慣の値（通算日数用）。
    prisma.diaryEntryValue.findMany({
      where: {
        entry: { userId },
        OR: [{ entry: { date: period } }, { component: { type: { in: ["HABIT", "ABSTAIN"] } } }],
      },
      select: { entryId: true, componentId: true, value: true },
    }),
    // 習慣の全記録に日付を付けるため。
    prisma.diaryEntry.findMany({
      where: {
        userId,
        date: { gte: dateKeyToUtcDate(FIRST_TRACKED_DAY), lte: dateKeyToUtcDate(today) },
      },
      select: { id: true, date: true },
    }),
    prisma.dayEvaluation.findMany({
      where: { entry: { userId, date: period } },
      select: { entryId: true, score: true },
    }),
  ]);

  const dateByEntryId = new Map(periodEntries.map((e) => [e.id, dateToKey(e.date)]));
  const scoreByEntryId = new Map(evaluations.map((e) => [e.entryId, e.score]));
  const entries = periodEntries.map((e) => {
    const score = scoreByEntryId.get(e.id);
    const ratingLabel =
      score != null
        ? `${score} ${scoreLabel(score)}`
        : e.rating != null
          ? `自己評価 ${SELF_RATING_LABELS[e.rating]}`
          : null;
    return { ...e, score, ratingLabel, values: values.filter((v) => v.entryId === e.id) };
  });

  const scoreByDay = new Map(entries.map((e) => [dateToKey(e.date), e.score]));
  const cells = days.map((key) => ({ key, rating: scoreByDay.get(key) ?? null }));

  const scores = evaluations.flatMap((e) => (e.score === null ? [] : [e.score]));
  const avg =
    scores.length > 0 ? (scores.reduce((sum, n) => sum + n, 0) / scores.length).toFixed(1) : "—";

  // 習慣状況: 各習慣の通算達成日数と、この期間での達成日数を集計する。
  const habitStatuses = habitComponents.flatMap((c) => {
    const habits = (c.config as HabitConfig).habits ?? [];
    return habits.map((h) => {
      const targetDays = HABIT_TARGET_DAYS[h.difficulty];
      let total = 0;
      const checkedKeys = new Set<string>();
      for (const v of values) {
        if (v.componentId !== c.id) continue;
        if ((v.value as HabitValue | null)?.[h.id] !== true) continue;
        total += 1;
        const key = dateByEntryId.get(v.entryId);
        if (key) checkedKeys.add(key);
      }
      // 期間内の各日の達成状況（done=達成 / miss=未達成 / future=未来日）。
      const daily = days.map((key) => ({
        key,
        day: dayOfMonth(key),
        state: checkedKeys.has(key)
          ? ("done" as const)
          : key > today
            ? ("future" as const)
            : ("miss" as const),
      }));
      const remaining = Math.max(0, targetDays - total);
      return {
        id: h.id,
        name: h.name,
        difficulty: h.difficulty,
        targetDays,
        total,
        periodCount: checkedKeys.size,
        remaining,
        achieved: remaining === 0,
        daily,
      };
    });
  });

  // 習慣の全記録。
  const answeredDates = new Map(answeredEntries.map((e) => [e.id, dateToKey(e.date)]));
  const answers = groupAnswers(
    values.flatMap((v) => {
      const date = answeredDates.get(v.entryId);
      return date ? [{ date, value: v.value }] : [];
    }),
  );
  const now = new Date().getTime();
  const notes: Record<string, HabitNote[]> = {};
  for (const { entryId, value } of values) {
    const date = answeredDates.get(entryId);
    if (!date || !isAbstainValue(value)) continue;
    for (const [id, a] of Object.entries(value)) {
      const trigger = a.kept ? "" : a.trigger.trim();
      const note = a.note?.trim() ?? "";
      if (trigger || note) (notes[id] ??= []).push({ date, kept: a.kept, trigger, note });
    }
  }
  const items = habitComponents.flatMap((c) => (c.config as AbstainConfig | null)?.items ?? []);
  const records = items.map((item) => {
    const own = answers[item.id] ?? {};
    const { count, streak } = habitProgress(item, own, today, now);
    const ownNotes = (notes[item.id] ?? []).sort((a, b) => (a.date < b.date ? 1 : -1)); // 新しい順
    return { item, answers: own, count, streak, notes: ownNotes };
  });
  const active = records.filter((r) => isActive(r.item));
  const formed = records.filter((r) => !isActive(r.item));
  const activeNames = new Set(active.map((r) => r.item.name));

  const prevStart =
    periodType === "WEEK" ? shiftDateKey(start, -7) : addMonths(start, -1);
  const nextStart =
    periodType === "WEEK" ? shiftDateKey(start, 7) : addMonths(start, 1);
  const periodLabel =
    periodType === "WEEK" ? `${from} 〜 ${to}` : monthLabel(start);

  const base = (start: string) =>
    `/review?period=${periodType === "WEEK" ? "week" : "month"}&start=${start}`;

  // AI振り返り用プロンプト（長期目標＋この期間の各項目の入力情報）。
  const aiPrompt = buildPeriodPrompt({
    periodType,
    periodLabel,
    aspiration: user.aspiration ?? null,
    longTermGoal: user.longTermGoal ?? null,
    longTermGoalDate: user.longTermGoalDate ? dateToKey(user.longTermGoalDate) : null,
    review: {
      goal: review?.goal ?? "",
      wentWell: review?.wentWell ?? "",
      couldImprove: review?.couldImprove ?? "",
      nextActions: review?.nextActions ?? "",
    },
    filledDays: entries.length,
    totalDays: days.length,
    avgRating: scores.length > 0 ? `${avg}（${MAX_SCORE}段階）` : avg,
    habits: habitStatuses.map((h) => ({
      name: h.name,
      achieved: h.achieved,
      remaining: h.remaining,
      targetDays: h.targetDays,
      periodCount: h.periodCount,
    })),
    promises: active.map(({ item, answers, count, notes }) => ({
      name: item.cue ? `${item.cue} → ${item.name}` : item.name,
      count,
      days: days.filter((d) => d >= item.since && d <= today).map((d) => answers[d]?.kept ?? null),
      triggers: notes.flatMap((n) => (n.date >= from && n.date <= to && n.trigger ? [n.trigger] : [])),
      notes: notes.flatMap((n) => (n.date >= from && n.date <= to && n.note ? [n.note] : [])),
    })),
    entries: entries.map((e) => ({
      date: dateToKey(e.date),
      ratingLabel: e.ratingLabel,
      preview: previewFromValues(e.values),
    })),
  });

  return (
    <div className="flex flex-col gap-7">
      <div className="flex items-center justify-between">
        <h1 className="text-xl">Review</h1>
        <div className="flex gap-1 text-sm">
          <Tab href="/review?period=week" label="1週間" active={periodType === "WEEK"} />
          <Tab href="/review?period=month" label="1ヶ月" active={periodType === "MONTH"} />
        </div>
      </div>

      {/* 期間ナビ */}
      <div className="flex items-center justify-between text-sm">
        <Link prefetch href={base(prevStart)} className="text-zinc-400 hover:text-zinc-100">
          ← 前へ
        </Link>
        <span>{periodLabel}</span>
        <Link prefetch href={base(nextStart)} className="text-zinc-400 hover:text-zinc-100">
          次へ →
        </Link>
      </div>

      {/* サマリー（評価推移＋指標） */}
      <section className="panel flex flex-col gap-5">
        <RatingTrend cells={cells} />
        <div className="flex gap-6 text-sm">
          <span className="text-zinc-400">
            記入 <span className="text-zinc-100">{entries.length}</span> / {days.length} 日
          </span>
          <span className="text-zinc-400">
            平均評価 <span className="text-zinc-100">{avg}</span>
          </span>
        </div>
      </section>

      {/* 習慣の全記録（期間の切り替えに関係なく、始めた日から） */}
      {active.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs text-zinc-500">習慣</h2>
          <ul className="flex flex-col gap-2">
            {active.map((r) => (
              <HabitRecord key={r.item.id} {...r} today={today} />
            ))}
          </ul>
        </section>
      )}
      {formed.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs text-zinc-500">身についた習慣</h2>
          <ul className="flex flex-col gap-2">
            {formed.map((r) => (
              <HabitRecord
                key={r.item.id}
                {...r}
                today={today}
                canRestart={!activeNames.has(r.item.name)}
              />
            ))}
          </ul>
        </section>
      )}

      {/* 目標と振り返り */}
      <section className="flex flex-col gap-3">
        <PeriodReflection
          key={`${periodType}:${start}`}
          periodType={periodType}
          periodStart={start}
          initial={{
            goal: review?.goal ?? "",
            wentWell: review?.wentWell ?? "",
            couldImprove: review?.couldImprove ?? "",
            nextActions: review?.nextActions ?? "",
          }}
        />
      </section>

      {/* 習慣状況 */}
      {habitStatuses.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs text-zinc-500">
            習慣状況
          </h2>
          <ul className="flex flex-col gap-2">
            {habitStatuses.map((h) => (
              <li key={h.id} className="panel flex flex-col gap-3">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm">{h.name}</span>
                  <span className="shrink-0 text-right text-xs">
                    {h.achieved ? (
                      <span className="text-zinc-100">目標達成</span>
                    ) : (
                      <span className="text-zinc-400">
                        残り{" "}
                        <span className="text-zinc-100">{h.remaining}</span>
                        {" / "}
                        {h.targetDays} 日
                      </span>
                    )}
                  </span>
                </div>
                {/* 期間内の日別達成状況 */}
                <div className="flex flex-wrap gap-x-1 gap-y-1.5">
                  {h.daily.map((d) => (
                    <div key={d.key} className="flex w-5 flex-col items-center gap-1">
                      <span
                        title={d.state === "done" ? "達成" : d.state === "miss" ? "未達成" : "未来"}
                        className={`size-2.5 rounded-full ${
                          d.state === "done"
                            ? "bg-zinc-100"
                            : d.state === "miss"
                              ? "bg-zinc-600"
                              : "bg-zinc-800"
                        }`}
                      />
                      <span className="text-[10px] tabular-nums text-zinc-500">{d.day}</span>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 期間内の日記一覧 */}
      <section className="flex flex-col gap-2">
        <h2 className="text-xs text-zinc-500">
          この期間の日記
        </h2>
        {entries.length === 0 ? (
          <p className="text-sm text-zinc-500">この期間の記入はありません。</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {entries.map((e) => {
              const key = dateToKey(e.date);
              return (
                <li key={key}>
                  <Link
                    href={`/?d=${key}`}
                    className="panel flex items-center justify-between gap-4"
                  >
                    <span className="text-sm">{key}</span>
                    <span className="flex-1 truncate text-sm text-zinc-400">
                      {previewFromValues(e.values)}
                    </span>
                    {e.ratingLabel && (
                      <span className="shrink-0 text-xs text-zinc-500">
                        {e.ratingLabel}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 最下部: この期間の入力内容と長期目標を Claude に渡して振り返る */}
      <AiReflectionButton prompt={aiPrompt} />
    </div>
  );
}

function Tab({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      prefetch
      href={href}
      aria-current={active ? "page" : undefined}
      className="choice px-4 py-2"
    >
      {label}
    </Link>
  );
}
