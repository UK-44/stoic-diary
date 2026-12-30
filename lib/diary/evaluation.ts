import { isAbstainValue, valueToPlainText, type ComponentValue } from "./types";

// その日の評価のうち、画面でも使うもの（AI への指示は lib/ai/evaluation.ts）。

/** 5 段階の基準（添字 = 点）。 */
export const RUBRIC = [
  null,
  { label: "流された", criterion: "ほとんど守れず、向き合った跡もない" },
  { label: "甘い", criterion: "守れたのは半分未満、または言い訳で済ませている" },
  { label: "及第", criterion: "半分以上は守ったが、流された場面がある" },
  { label: "良い", criterion: "約8割以上を守り、破ったものは原因と向き合っている" },
  {
    label: "最高傑作",
    criterion: "習慣をすべて守り、目標に近づく行動か、次に活きる気づきが具体的にある",
  },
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
