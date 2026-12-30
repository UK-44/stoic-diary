import { prisma } from "@/lib/db";
import { monthStartKey, todayKey } from "@/lib/date";

// AI の利用料金を記録し、月の上限を超える呼び出しをしないようにする。

/** 月の上限（円）。 */
export const MONTHLY_LIMIT_YEN = 500;
/** 円に直すときの 1 ドルの値段。円安になっても上限を超えないよう、高めに見ておく。 */
const YEN_PER_USD = 200;
const LIMIT_MICRO_USD = (MONTHLY_LIMIT_YEN / YEN_PER_USD) * 1_000_000;

/** Haiku 5.5 の 1 トークンあたりの料金（100 万分の 1 ドル）。入力が 10 万トークン以下のとき。 */
const INPUT_PRICE = 0.1;
const OUTPUT_PRICE = 0.5;

export const costMicroUsd = (inputTokens: number, outputTokens: number) =>
  Math.ceil(inputTokens * INPUT_PRICE + outputTokens * OUTPUT_PRICE);

/**
 * 呼び出す前に、かかりうる最大額を今月分に足しておく。上限を超えるなら null。
 * 途中で通信が切れて実際の額が分からなくなっても、少なく数えないようにするため。
 */
export async function reserveUsage(
  userId: string,
  model: string,
  maxCost: number,
): Promise<string | null> {
  const monthStart = new Date(`${monthStartKey(todayKey())}T00:00:00+09:00`);
  const { _sum } = await prisma.aiUsage.aggregate({
    where: { createdAt: { gte: monthStart } }, // 請求は API キー全体なので、全員分を合計する
    _sum: { costMicroUsd: true },
  });
  if ((_sum.costMicroUsd ?? 0) + maxCost > LIMIT_MICRO_USD) return null;
  const { id } = await prisma.aiUsage.create({
    data: { userId, model, costMicroUsd: maxCost },
    select: { id: true },
  });
  return id;
}

/** 実際に使った量で記録し直す。 */
export async function settleUsage(id: string, inputTokens: number, outputTokens: number) {
  await prisma.aiUsage.update({
    where: { id },
    data: { inputTokens, outputTokens, costMicroUsd: costMicroUsd(inputTokens, outputTokens) },
  });
}
