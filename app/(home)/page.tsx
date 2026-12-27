import { requireUser, requireUserId } from "@/lib/auth";
import { dateToKey, isDateKey, todayKey, weekKeys } from "@/lib/date";
import { loadDiaryHome } from "@/lib/diary/home-data";
import { DiaryHome } from "@/components/diary/DiaryHome";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ d?: string }>;
}) {
  const [userId, { d }] = await Promise.all([requireUserId(), searchParams]);
  const week = weekKeys(d && isDateKey(d) ? d : todayKey());
  const load = () => loadDiaryHome(userId, week[0], week[6]);

  const [user, data] = await Promise.all([requireUser(), load()]);
  // 初回ログイン時は requireUser() が既定の項目を作るので、作成後に読み直す。
  const initial = data.components.length > 0 ? data : await load();

  return (
    <DiaryHome
      initial={initial}
      goals={{
        aspiration: user.aspiration ?? null,
        longTermGoal: user.longTermGoal ?? null,
        longTermGoalDate: user.longTermGoalDate ? dateToKey(user.longTermGoalDate) : null,
      }}
    />
  );
}
