import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { prisma } from "@/lib/db";
import { dateKeyToUtcDate, dateToKey, shiftDateKey } from "@/lib/date";
import { hasRecord } from "@/lib/diary/evaluation";
import { resolveForm } from "@/lib/diary/form-resolver";
import { loadDiaryHome } from "@/lib/diary/home-data";
import type { DayEvaluation } from "@/lib/diary/types";
import { buildEvaluationInput, EVALUATION_SYSTEM, EvaluationSchema } from "./evaluation";
import { costMicroUsd, MONTHLY_LIMIT_YEN, reserveUsage, settleUsage } from "./usage";

const MODEL = "claude-haiku-5-5";
/** 考える分も含めた出力の上限。 */
const MAX_TOKENS = 8_000;
/** これより長い記録は送らない（1 回の料金の上限を決めるため）。 */
const MAX_INPUT_CHARS = 20_000;
const MAX_RETRIES = 1;
const TIMEOUT_MS = 50_000;

export type EvaluateResult =
  | { ok: true; evaluation: DayEvaluation; /** 保存が確定した時刻（ms） */ savedAt: number }
  | { ok: false; error: string };

const fail = (error: string): EvaluateResult => ({ ok: false, error });
const RETRY = "評価できませんでした。もう一度押してください。";

/** SDK の parse は、途中で止められた回答で例外になり理由も料金も分からなくなるので、自分で読む。 */
function parseOutput(response: Anthropic.Message) {
  const text = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  try {
    return EvaluationSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** その日の記録を AI に評価させて保存する。失敗したときは、前の評価をそのまま残す。 */
export async function evaluateDay(userId: string, dateKey: string): Promise<EvaluateResult> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return fail("API キーが設定されていないため、評価できません。");
  }

  const evaluatedAt = new Date(); // 必ず記録を読む前に取る（これ以降の書き直しに気づくため）
  const date = dateKeyToUtcDate(dateKey);
  const [user, entry, data] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { aspiration: true, longTermGoal: true, longTermGoalDate: true },
    }),
    prisma.diaryEntry.findUnique({
      where: { userId_date: { userId, date } },
      select: { id: true },
    }),
    loadDiaryHome(userId, shiftDateKey(dateKey, -7), dateKey),
  ]);
  const { components } = resolveForm(data, data.days, dateKey);
  if (!entry || !hasRecord(components.map((c) => c.value))) {
    return fail("習慣かメモを書くと評価できます。");
  }

  const input = buildEvaluationInput({
    dateKey,
    components,
    days: data.days,
    aspiration: user.aspiration,
    longTermGoal: user.longTermGoal,
    longTermGoalDate: user.longTermGoalDate ? dateToKey(user.longTermGoalDate) : null,
  });
  if (input.length > MAX_INPUT_CHARS) return fail("記録が長すぎるため、評価できません。");

  // 日本語は 1 文字が 2 トークンを超えることはまずないので、文字数の 2 倍で見積もる。
  const maxInput = (EVALUATION_SYSTEM.length + input.length) * 2 + 1_000;
  const usageId = await reserveUsage(
    userId,
    MODEL,
    costMicroUsd(maxInput, MAX_TOKENS) * (1 + MAX_RETRIES),
  );
  if (!usageId) {
    return fail(`今月の AI 評価は上限（${MONTHLY_LIMIT_YEN}円）に届きました。来月また使えます。`);
  }

  try {
    const client = new Anthropic({ maxRetries: MAX_RETRIES, timeout: TIMEOUT_MS });
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: EVALUATION_SYSTEM,
      messages: [{ role: "user", content: input }],
      output_config: { effort: "medium", format: zodOutputFormat(EvaluationSchema) },
    });
    await settleUsage(usageId, response.usage.input_tokens, response.usage.output_tokens);

    const output = response.stop_reason === "end_turn" ? parseOutput(response) : null;
    if (!output) {
      console.error(
        "evaluateDay: 使える回答がない",
        response.stop_reason,
        response.stop_details?.category,
      );
      return fail(
        response.stop_reason === "refusal" ? "この日の内容は、AI が評価を控えました。" : RETRY,
      );
    }

    const evaluation = {
      score: output.score,
      headline: output.headline.trim(),
      review: output.review.trim(),
    };
    const row = { ...evaluation, nextAction: "", model: MODEL, evaluatedAt };
    await prisma.dayEvaluation.upsert({
      where: { entryId: entry.id },
      update: row,
      create: { entryId: entry.id, ...row },
    });
    return {
      ok: true,
      evaluation: { ...evaluation, evaluatedAt: evaluatedAt.toISOString(), stale: false },
      savedAt: Date.now(),
    };
  } catch (e) {
    console.error("evaluateDay failed", e);
    if (e instanceof Anthropic.APIError && e.status !== undefined) {
      // エラーで返ってきた呼び出しには料金がかからない。
      await settleUsage(usageId, 0, 0).catch(() => {});
      if (e instanceof Anthropic.AuthenticationError) {
        return fail("API キーが正しくないため、評価できません。");
      }
      if (e instanceof Anthropic.PaymentRequiredError) {
        return fail("API の残高が足りないため、評価できません。");
      }
      if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.OverloadedError) {
        return fail("AI が混み合っています。少し待ってから押してください。");
      }
    }
    return fail(RETRY);
  }
}
