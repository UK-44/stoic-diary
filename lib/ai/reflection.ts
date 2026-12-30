import {
  ABSTAIN_KINDS,
  abstainKind,
  isAbstainValue,
  isShingitaiValue,
  SHINGITAI_PARTS,
  valueToPlainText,
  type AbstainKind,
  type AbstainValue,
  type ComponentValue,
  type ShingitaiValue,
} from "@/lib/diary/types";
import { HABIT_GOAL } from "@/lib/diary/progress";
import { isIos } from "@/lib/device";
import type { PeriodType } from "@/lib/generated/prisma/enums";

// 日次の総合評価ラベル（DiaryEditor と揃える）。
const DAILY_RATING_LABELS = ["", "悪い", "普通", "良い", "最高"];

/** iPhone 側で用意しておくショートカットの名前（変えるとショートカットが見つからなくなる）。 */
export const SHORTCUT_NAME = "AskClaude";

/** クリップボードの内容を渡して実行し、終わったら回答（result）付きで /reflection を開かせる URL。 */
function shortcutUrl(origin: string): string {
  const back = encodeURIComponent(`${origin}/reflection`);
  return `shortcuts://x-callback-url/run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}&input=clipboard&x-success=${back}&x-error=${back}`;
}

export type ReflectionResult = "shortcut" | "copied" | "failed";

/**
 * 振り返りプロンプト（全文）を Claude に渡す。
 * - iPhone / iPad: コピーしてショートカットを実行する。回答は /reflection に戻って表示する。
 * - それ以外: コピーして Claude を新規タブで開く（入力欄には手動で貼り付ける）。
 *
 * プロンプトは長文なので URL には載せず、クリップボードで渡す。
 */
export async function askClaude(prompt: string): Promise<ReflectionResult> {
  if (isIos()) {
    // コピーできていないまま実行すると、前にコピーした無関係な内容が送られてしまう。
    if (!(await copy(prompt))) return "failed";
    window.location.assign(shortcutUrl(window.location.origin));
    return "shortcut";
  }
  const copying = copy(prompt);
  // コピーを待ってから開くと、ポップアップとしてブロックされることがある。
  window.open("https://claude.ai/new", "_blank", "noopener");
  return (await copying) ? "copied" : "failed";
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export type Goals = {
  aspiration: string | null;
  longTermGoal: string | null;
  longTermGoalDate: string | null;
};

/** HTML/値 → プレーンテキスト（空なら空文字）。 */
function toText(value: ComponentValue | string | null | undefined): string {
  if (value == null || value === "") return "";
  return valueToPlainText(value as ComponentValue);
}

/** 心技体は、どれについて何をやり、どう振り返ったかが分かる形で書き出す。 */
function shingitaiToText(value: ShingitaiValue): string {
  return SHINGITAI_PARTS.flatMap(({ key, label }) => {
    const { todos, reflection } = value[key];
    const rows = todos
      .filter((t) => t.text.trim() !== "")
      .map((t) => `- ${t.checked ? "[済]" : "[未]"} ${t.text.trim()}`);
    const text = toText(reflection);
    if (text) rows.push(`振り返り: ${text}`);
    return rows.length > 0 ? [`＜${label}＞`, ...rows] : [];
  }).join("\n");
}

function abstainToText(value: AbstainValue): string {
  return ABSTAIN_KINDS.flatMap(({ kind, label }) => {
    const rows = Object.values(value)
      .filter((a) => abstainKind(a) === kind)
      .map(({ name, kept, trigger, note }) => {
        const cause = !kept && trigger.trim() ? `（きっかけ: ${trigger.trim()}）` : "";
        const memo = note?.trim() ? `（メモ: ${note.trim()}）` : "";
        return `- [${kept ? "守った" : "破った"}] ${name}${cause}${memo}`;
      });
    return rows.length > 0 ? [`＜${label}＞`, ...rows] : [];
  }).join("\n");
}

/**
 * コーチングの指示文。単なる要約・反復ではなく、多角的な分析と
 * 目標とのギャップの指摘、具体的な改善策を引き出すよう強く指定する。
 */
function coachInstruction(scopeLabel: string, nextLabel: string): string {
  return `
あなたは私の専属コーチ兼戦略アドバイザーです。
私の長期目標への到達確率を最大化するために、私の日記・習慣・行動を分析し、改善策を提案してください。

目的は、私を慰めることではなく、長期目標への到達確率を最大化することです。

## 基本姿勢
- 妥協しない
- 言い訳を見抜く
- 耳の痛い指摘を避けない
- 人格ではなく行動を評価する
- 必ず改善できる行動まで落とし込む

## ルール
- ストア哲学（自分で制御できることに集中する）の視点を軸に、Andrew Huberman博士のように脳科学・心理学・行動科学・習慣形成の知見も取り入れてください。
- 口調はDavid Gogginsを完全に模倣してください。
- 日記の要約・言い換えはしない
- 一般論ではなく日記を根拠に分析する
- その上で、ユーザが認識していない深層心理・根本原因まで分析する。
- 私の合理化・先延ばし・逃げ・認知の歪みがあれば遠慮なく指摘する
- 甘い励ましは不要
- 結論から書く
- 簡潔に書く（1項目3〜5文まで）

## 出力

### 1. 現実
長期目標に対する現在地を率直に評価してください。
このまま続けた場合の見通しも一言で述べてください。

### 2. パターン
繰り返している行動・思考・感情のクセと、その根本原因を分析してください。

### 3. 最大の課題
今の私の成長を最も妨げているものを重要度順に3つ挙げてください。
「一つしか直せないなら何か」も答えてください。

### 4. ${nextLabel}やること
${nextLabel}から実行する行動を3つ。
各項目は
- 行動
- なぜ効くのか
を1文ずつ。

### 5. 自問
今の私が向き合うべき本質的な問いを1〜2個。

## 最後に
「一番厳しい一言」を一文だけ書いてください。

回答は箇条書きを中心に、前置きや比喩は不要。
`;
}

/** 目指す姿と長期目標（どちらも設定されているものだけ）。 */
function goalBlock(goals: Goals): string[] {
  const { aspiration, longTermGoal: goal, longTermGoalDate: goalDate } = goals;
  const lines: string[] = [];
  if (aspiration?.trim()) lines.push("# 目指す姿", aspiration, "");
  if (goal?.trim()) lines.push("# 長期目標", goalDate ? `${goal}（〜${goalDate}）` : goal, "");
  return lines;
}

// --- 日次 ---

export type DailyItem = { name: string; value: ComponentValue | null };

export function buildDailyPrompt(args: Goals & {
  dateKey: string;
  rating: number | null;
  items: DailyItem[];
}): string {
  const lines: string[] = [
    coachInstruction("今日", "明日"),
    "",
    ...goalBlock(args),
    `# ${args.dateKey} の記録`,
  ];
  if (args.rating != null) {
    lines.push(`総合評価: ${DAILY_RATING_LABELS[args.rating] ?? args.rating}`);
  }
  for (const it of args.items) {
    const text = isShingitaiValue(it.value)
      ? shingitaiToText(it.value)
      : isAbstainValue(it.value)
        ? abstainToText(it.value)
        : toText(it.value);
    if (!text) continue;
    lines.push(`【${it.name}】`, text);
  }
  return lines.join("\n");
}

// --- 週次/月次 ---

export type PeriodHabit = {
  name: string;
  achieved: boolean;
  remaining: number;
  targetDays: number;
  periodCount: number;
};

/** 習慣の約束（やること・やらないこと）の、この期間の結果。 */
export type PeriodPromise = {
  kind?: AbstainKind;
  name: string;
  count: number; // 始めてからの OK の日数
  days: (boolean | null)[]; // OK / NG / 未回答
  triggers: string[]; // NG のきっかけ
  notes: string[]; // 振り返りメモ
};

export type PeriodEntry = {
  date: string;
  ratingLabel: string | null;
  preview: string;
};

export function buildPeriodPrompt(args: Goals & {
  periodType: PeriodType;
  periodLabel: string;
  review: { goal: string; wentWell: string; couldImprove: string; nextActions: string };
  filledDays: number;
  totalDays: number;
  avgRating: string;
  habits: PeriodHabit[];
  promises?: PeriodPromise[];
  entries: PeriodEntry[];
}): string {
  const isWeek = args.periodType === "WEEK";
  const scopeLabel = isWeek ? "この1週間" : "この1ヶ月";
  const nextLabel = isWeek ? "来週" : "来月";
  const goalLabel = isWeek ? "週間目標" : "月間目標";

  const lines: string[] = [
    coachInstruction(scopeLabel, nextLabel),
    "",
    ...goalBlock(args),
    `# ${args.periodLabel} の振り返り`,
  ];

  const r = args.review;
  const reviewRows: [string, string][] = [
    [goalLabel, toText(r.goal)],
    ["うまくできたこと", toText(r.wentWell)],
    ["もっと改善できたこと", toText(r.couldImprove)],
    ["次のサイクルで取り組むこと", toText(r.nextActions)],
  ];
  for (const [label, text] of reviewRows) {
    if (text) lines.push(`${label}: ${text}`);
  }

  lines.push("", "# 指標", `記入: ${args.filledDays}/${args.totalDays}日 / 平均評価: ${args.avgRating}`);

  if (args.promises && args.promises.length > 0) {
    lines.push("", `# 習慣（OK ${HABIT_GOAL}日で身についたかを確かめる）`);
    for (const p of args.promises) {
      const label = ABSTAIN_KINDS.find((k) => k.kind === abstainKind(p))!.label;
      const times = (v: boolean | null) => p.days.filter((d) => d === v).length;
      lines.push(
        `- ${label}「${p.name}」: 通算OK ${p.count}日 / この期間 守った${times(true)}日・破った${times(false)}日・未回答${times(null)}日`,
      );
      if (p.triggers.length > 0) lines.push(`  破ったきっかけ: ${p.triggers.join(" / ")}`);
      if (p.notes.length > 0) lines.push(`  メモ: ${p.notes.join(" / ")}`);
    }
  }

  if (args.habits.length > 0) {
    lines.push("", "# 習慣状況");
    for (const h of args.habits) {
      lines.push(
        h.achieved
          ? `${h.name}: 目標達成（${h.targetDays}日）`
          : `${h.name}: この期間 ${h.periodCount}日 / 目標まで残り${h.remaining}日（目標${h.targetDays}日）`,
      );
    }
  }

  if (args.entries.length > 0) {
    lines.push("", "# この期間の日記");
    for (const e of args.entries) {
      const rating = e.ratingLabel ? `[${e.ratingLabel}] ` : "";
      const preview = e.preview || "（本文なし）";
      lines.push(`- ${e.date}: ${rating}${preview}`);
    }
  }

  return lines.join("\n");
}
