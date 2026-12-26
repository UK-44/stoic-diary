"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { dateKeyToUtcDate, isDateKey } from "@/lib/date";
import type { ComponentValue } from "./types";

export type SaveDiaryInput = {
  dateKey: string;
  rating: number | null;
  /** 変更した項目だけでよい（含まれない項目は保存済みの値のまま） */
  values: { componentId: string; value: ComponentValue }[];
};

export type SaveDiaryResult =
  | { ok: true; /** 保存が確定した時刻（サーバー時刻・ms） */ savedAt: number }
  | { ok: false; error: string };

/** 日記エントリを (userId, date) で upsert し、各コンポーネント値を保存する。 */
export async function saveDiaryEntry(
  input: SaveDiaryInput,
): Promise<SaveDiaryResult> {
  const userId = await requireUserId();

  if (!isDateKey(input.dateKey)) {
    return { ok: false, error: "日付の形式が不正です" };
  }
  if (input.rating !== null && (input.rating < 1 || input.rating > 4)) {
    return { ok: false, error: "総合評価は 1〜4 で指定してください" };
  }

  const date = dateKeyToUtcDate(input.dateKey);

  try {
    await prisma.$transaction(async (tx) => {
      const entry = await tx.diaryEntry.upsert({
        where: { userId_date: { userId, date } },
        update: { rating: input.rating },
        create: { userId, date, rating: input.rating },
      });

      for (const { componentId, value } of input.values) {
        await tx.diaryEntryValue.upsert({
          where: { entryId_componentId: { entryId: entry.id, componentId } },
          update: { value: value as object },
          create: { entryId: entry.id, componentId, value: value as object },
        });
      }
    });
  } catch (e) {
    console.error("saveDiaryEntry failed", e);
    return { ok: false, error: "保存に失敗しました" };
  }

  const savedAt = Date.now();
  // ブラウザが保持・先読みしている全ページ（Review / Search など）の古い内容も破棄される。
  revalidatePath("/");
  return { ok: true, savedAt };
}
