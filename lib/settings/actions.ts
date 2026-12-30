"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Prisma } from "@/lib/generated/prisma/client";
import { dateKeyToUtcDate, isDateKey, todayKey } from "@/lib/date";
import { FIXED_KEYS } from "@/lib/diary/fixed";
import { isActive, MAX_ACTIVE_HABITS } from "@/lib/diary/progress";
import {
  abstainKind,
  type AbstainConfig,
  type AbstainItem,
  type ComponentType,
  type HabitItem,
} from "@/lib/diary/types";

export type ActionResult = { ok: true } | { ok: false; error: string };

// ---------- アカウント ----------

/** 長期目標（テキスト＋対象日）を保存する。 */
export async function saveLongTermGoal(
  goal: string,
  date: string,
): Promise<ActionResult> {
  const user = await requireUser();
  const value = goal.trim() === "" ? null : goal.trim();
  const goalDate = date && isDateKey(date) ? dateKeyToUtcDate(date) : null;
  await prisma.user.update({
    where: { id: user.id },
    data: { longTermGoal: value, longTermGoalDate: goalDate },
  });
  revalidatePath("/settings");
  revalidatePath("/");
  return { ok: true };
}

// ---------- 項目（コンポーネント） ----------
// テンプレ（種類）は固定。ユーザーはどのテンプレを使い、どんな名前・並び順にするかを決める。

export type ComponentInput = {
  name: string;
  placeholder?: string; // RICH_TEXT
  groups?: string[]; // LABELED_TEXT
  message?: string; // FIXED_MESSAGE
  habits?: HabitItem[]; // HABIT（名前空の行は捨て、ID が無ければ採番）
  items?: AbstainItem[]; // ABSTAIN（名前空の行は捨て、開始日が無ければ今日から）
};

function buildConfig(type: ComponentType, input: ComponentInput): Prisma.InputJsonValue {
  switch (type) {
    case "RICH_TEXT":
    case "CHECKBOX_LIST":
      return input.placeholder ? { placeholder: input.placeholder } : {};
    case "LABELED_TEXT":
      return { groups: (input.groups ?? []).filter((g) => g.trim() !== "") };
    case "FIXED_MESSAGE":
      return { message: input.message ?? "" };
    case "HABIT":
      return {
        habits: (input.habits ?? [])
          .map((h) => ({
            id: h.id && h.id.trim() !== "" ? h.id : crypto.randomUUID(),
            name: h.name.trim(),
            difficulty: h.difficulty,
          }))
          .filter((h) => h.name !== ""),
      };
    case "ABSTAIN":
      return {
        items: (input.items ?? [])
          .map((it) => ({
            id: it.id,
            kind: abstainKind(it),
            name: it.name.trim(),
            cue: it.cue?.trim() || undefined,
            since: isDateKey(it.since) ? it.since : todayKey(),
            addedOn: it.addedOn,
            formedOn: it.formedOn,
            notYetOn: it.notYetOn,
          }))
          .filter((it) => it.name !== ""),
      };
    default:
      return {};
  }
}

export async function createComponent(
  type: ComponentType,
  input: ComponentInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const name = input.name.trim();
  if (name === "") return { ok: false, error: "項目名を入力してください" };

  // key は自動採番（手入力しない）。order は末尾。
  // 件数ベースだと削除後に既存キーと衝突する（@@unique([userId, key])）ため、
  // 既存の "cN" キーの最大連番 + 1 で採番する。
  const [existing, agg] = await Promise.all([
    prisma.diaryComponent.findMany({
      where: { userId: user.id },
      select: { key: true },
    }),
    prisma.diaryComponent.aggregate({ where: { userId: user.id }, _max: { order: true } }),
  ]);
  const maxKeyNum = existing.reduce((max, c) => {
    const m = /^c(\d+)$/.exec(c.key);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);

  try {
    await prisma.diaryComponent.create({
      data: {
        userId: user.id,
        key: `c${maxKeyNum + 1}`,
        name,
        type,
        config: buildConfig(type, input),
        order: (agg._max.order ?? 0) + 10,
      },
    });
  } catch {
    return { ok: false, error: "作成に失敗しました" };
  }
  revalidatePath("/settings");
  revalidatePath("/");
  return { ok: true };
}

export async function updateComponent(
  id: string,
  input: ComponentInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const existing = await prisma.diaryComponent.findFirst({ where: { id, userId: user.id } });
  if (!existing) return { ok: false, error: "対象が見つかりません" };
  if (input.name.trim() === "") return { ok: false, error: "項目名を入力してください" };
  // 心技体の詳細は DB で管理する。画面からの更新で消してしまわないようにする。
  if (existing.type === "SHINGITAI") return { ok: false, error: "この項目は変更できません" };
  if (existing.type === "ABSTAIN") {
    const active = (items: AbstainItem[] = []) =>
      items.filter((it) => isActive(it) && it.name.trim() !== "").length;
    // すでに超えている分の編集までは止めない。
    const limit = Math.max(MAX_ACTIVE_HABITS, active((existing.config as AbstainConfig)?.items));
    if (active(input.items) > limit) return { ok: false, error: TOO_MANY_HABITS };
  }

  await prisma.diaryComponent.update({
    where: { id },
    data: { name: input.name.trim(), config: buildConfig(existing.type, input) },
  });
  revalidatePath("/settings");
  revalidatePath("/");
  return { ok: true };
}

const TOO_MANY_HABITS = `同時に取り組める習慣は${MAX_ACTIVE_HABITS}つまでです`;

/**
 * 66 回続いた習慣への答えを残す。
 * - formed: 身についた。毎日の画面から外し、枠を空ける
 * - notYet: まだ。このまま続ける
 * - again: 身についた習慣に、今日から改めて取り組む（身についた記録は残し、新しい習慣として始める）
 */
export async function answerHabitCheck(
  itemId: string,
  answer: "formed" | "notYet" | "again",
): Promise<ActionResult> {
  const user = await requireUser();
  const component = await prisma.diaryComponent.findUnique({
    where: { userId_key: { userId: user.id, key: "abstain" } },
  });
  const items = ((component?.config ?? {}) as AbstainConfig).items ?? [];
  const item = items.find((it) => it.id === itemId);
  if (!component || !item) return { ok: false, error: "対象が見つかりません" };
  if (answer === "again" && items.filter(isActive).length >= MAX_ACTIVE_HABITS) {
    return { ok: false, error: TOO_MANY_HABITS };
  }

  const today = todayKey();
  const { kind, name, cue } = item;
  const next: AbstainItem[] =
    answer === "again"
      ? [...items, { id: crypto.randomUUID(), kind, name, cue, since: today, addedOn: today }]
      : items.map((it) => {
          if (it.id !== itemId) return it;
          return answer === "formed" ? { ...it, formedOn: today } : { ...it, notYetOn: today };
        });
  await prisma.diaryComponent.update({
    where: { id: component.id },
    data: { config: { items: next } },
  });
  revalidatePath("/settings");
  revalidatePath("/review");
  revalidatePath("/");
  return { ok: true };
}

/**
 * 項目を完全に削除する。紐づく日記の入力データ（DiaryEntryValue）も
 * 外部キーの ON DELETE CASCADE により連動して削除される。
 */
export async function deleteComponent(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const existing = await prisma.diaryComponent.findFirst({
    where: { id, userId: user.id },
    select: { id: true, key: true },
  });
  if (!existing) return { ok: false, error: "対象が見つかりません" };
  if (FIXED_KEYS.includes(existing.key)) {
    return { ok: false, error: "固定の項目は削除できません" };
  }

  await prisma.diaryComponent.delete({ where: { id } });
  revalidatePath("/settings");
  revalidatePath("/");
  return { ok: true };
}

/** ドラッグ並び替え: 指定した id 順で order を振り直す。 */
export async function reorderComponents(orderedIds: string[]): Promise<ActionResult> {
  const user = await requireUser();
  const owned = await prisma.diaryComponent.findMany({
    where: { userId: user.id },
    select: { id: true },
  });
  const ownedIds = new Set(owned.map((c) => c.id));
  // 自分の全項目をちょうど 1 回ずつ含むことを検証（不足・重複・他人の項目を弾く）。
  if (
    orderedIds.length !== ownedIds.size ||
    new Set(orderedIds).size !== orderedIds.length ||
    !orderedIds.every((id) => ownedIds.has(id))
  ) {
    return { ok: false, error: "並び替えに失敗しました" };
  }

  await prisma.$transaction(
    orderedIds.map((id, i) =>
      prisma.diaryComponent.update({ where: { id }, data: { order: (i + 1) * 10 } }),
    ),
  );
  revalidatePath("/settings");
  revalidatePath("/");
  return { ok: true };
}

/** 並び順を 1 つ上/下に移動する（固定の項目を除いた隣と order を入れ替え）。 */
export async function moveComponent(
  id: string,
  direction: "up" | "down",
): Promise<ActionResult> {
  const user = await requireUser();
  const list = await prisma.diaryComponent.findMany({
    where: { userId: user.id, key: { notIn: FIXED_KEYS } },
    orderBy: { order: "asc" },
    select: { id: true, order: true },
  });

  const idx = list.findIndex((c) => c.id === id);
  if (idx < 0) return { ok: false, error: "対象が見つかりません" };
  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= list.length) return { ok: true };

  const a = list[idx];
  const b = list[swapIdx];
  await prisma.$transaction([
    prisma.diaryComponent.update({ where: { id: a.id }, data: { order: b.order } }),
    prisma.diaryComponent.update({ where: { id: b.id }, data: { order: a.order } }),
  ]);
  revalidatePath("/settings");
  revalidatePath("/");
  return { ok: true };
}
