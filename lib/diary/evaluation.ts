import { isAbstainValue, valueToPlainText, type ComponentValue } from "./types";

// その日の評価のうち、画面でも使うもの（AI への指示は lib/ai/evaluation.ts）。

/** 5 段階の基準（添字 = 点）。 */
export const RUBRIC = [
  null,
  { label: "流された", criterion: "大事なことをやらず、気にもしていない" },
  { label: "甘い", criterion: "大事なことをやっていない。または、言い訳で済ませている" },
  { label: "及第", criterion: "大事なことはやったが、流された場面がある" },
  { label: "良い", criterion: "大事なことをやった。失敗は軽く、原因まで考えている" },
  { label: "最高傑作", criterion: "大事なことを、難しい場面でもやった。目立った失敗がない" },
] as const;
export const MAX_SCORE = RUBRIC.length - 1;
export const scoreLabel = (score: number) => RUBRIC[score]?.label ?? "";

/** 評価の材料になる記入があるか（日記を開いただけの日は評価しない）。 */
export function hasRecord(values: (ComponentValue | null | undefined)[]): boolean {
  return values.some(
    (v) =>
      v != null &&
      (isAbstainValue(v) || valueToPlainText(v) !== "" || Object.values(v).includes(true)),
  );
}
