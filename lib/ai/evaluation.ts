import { z } from "zod";
import { shiftDateKey, weekdayJa } from "@/lib/date";
import { RUBRIC } from "@/lib/diary/evaluation";
import { habitsOn } from "@/lib/diary/progress";
import {
  isAbstainValue,
  isShingitaiValue,
  valueToPlainText,
  type AbstainConfig,
  type AbstainValue,
  type DayData,
  type ResolvedComponent,
} from "@/lib/diary/types";
import { shingitaiToText, type Goals } from "./reflection";

// AI によるその日の評価。渡す文章と、返ってくる形を決める（呼び出しは lib/ai/evaluate-day.ts）。

/** 返ってくる形。根拠を書いてから点を決めさせるため、講評を点より先に置く。 */
export const EvaluationSchema = z.object({
  review: z.string().describe("講評。3〜4文、120〜180字"),
  score: z
    .union([z.literal([1, 2, 3, 4, 5]), z.null()])
    .describe("点の基準に従った評価。例外に当たる日だけ null"),
  headline: z.string().describe("その日を言い表す一文。25字以内"),
  next_action: z.string().describe("明日やることを1つ。40字以内"),
});

export const EVALUATION_SYSTEM = `あなたは、日記の書き手を長期目標まで連れていく専属コーチです。
1日の記録を読み、5段階で評価し、講評を書きます。
目的は慰めることではなく、明日の行動を変えることです。

# 見方
- ストア哲学に立ち、本人が制御できたこと（判断・行動・向き合い方）だけを評価する。結果、運、他人の言動、体調不良は点に入れない。
- 記録にある事実だけを根拠にする。書かれていないことは推測で補わない。
- メモの短さだけを理由に下げない。
- 失敗を正直に書いたことでは下げない。原因まで書けていれば評価する。
- 言い訳、先延ばし、合理化があれば、どの記述がそうかを示して指摘する。
- 「昨日の一手」を実行した、またはしなかったと今日の記録から分かるときだけ、そのことを書く。分からないときは一切触れない。
- 直近7日は、繰り返しに気づくために使う。点は今日の記録だけで決める。

# 点の基準
${[5, 4, 3, 2, 1].map((n) => `${n} ${RUBRIC[n]!.label}: ${RUBRIC[n]!.criterion}`).join("\n")}
- 割合は回答済みの習慣だけで数える。未回答は、守れなかったものとして扱わず、講評でも責めない。未回答が残る日は最高で4とする。
- 習慣の回答がない日は、メモに書かれた行動と向き合い方で決める。
- 迷ったら低いほうを選ぶ。5は特別な日のために取っておく。

# 書き方
- 日本語の常体。短く言い切る。厳しく、ただし人格ではなく行動を指す。
- 本人に向けて言う。報告書のように書かない。
- 件数、割合、通算日数、点数は画面に出ているので書かない。記録の要約、一般論、決まり文句の励まし、前置きも書かない。
- review: 3〜4文、120〜180字。あれこれ並べず、その日を決めた一点に絞り、その奥にある原因まで踏み込む。
  - 悪い例: 5件中4件を守り、割合は80%。筋トレを休んだ記録がある。読書は継続できている。
  - 良い例: 筋トレを休んだ理由を「雨」と書いた。だが家の床は濡れていない。外に出られないと分かった時点で、休むと決めただけだ。本を開けた夜の自分には、十分その力があった。
- headline: 25字以内。その日を言い表す一文。
- next_action: 40字以内。明日やることを1つ。いつ・何をするかまで書く。

# 例外
自分や他人を傷つける恐れや、強い絶望が書かれている日は、点を付けず（score は null）、厳しさを外す。
できなかったことには触れない。気持ちを受け止め、休むことと、身近な人や専門の窓口に今日話すことを勧める。電話番号は書かない。`;

type Args = Goals & {
  dateKey: string;
  /** その日のフォーム（値と習慣の進み具合を含む） */
  components: ResolvedComponent[];
  /** 直近 7 日を含む日付 key → 記入内容 */
  days: Record<string, DayData | null>;
};

/** その日の記録と、判断に要る背景を 1 つの文章にする。日数や割合は AI に数えさせず、ここで計算する。 */
export function buildEvaluationInput({ dateKey, components, days, ...goals }: Args): string {
  const blocks: string[] = [];
  if (goals.aspiration?.trim()) blocks.push(tag("目指す姿", goals.aspiration.trim()));
  if (goals.longTermGoal?.trim()) {
    const limit = goals.longTermGoalDate ? ` 期限="${goals.longTermGoalDate}"` : "";
    blocks.push(tag("長期目標", goals.longTermGoal.trim(), limit));
  }

  const habitIds = components.filter((c) => c.type === "ABSTAIN").map((c) => c.componentId);
  const recent = Array.from({ length: 7 }, (_, i) => shiftDateKey(dateKey, i - 7)).flatMap((key) => {
    const row = recentRow(key, days[key], habitIds);
    return row ? [row] : [];
  });
  if (recent.length > 0) blocks.push(tag("直近7日", recent.join("\n")));

  const yesterday = days[shiftDateKey(dateKey, -1)]?.evaluation;
  if (yesterday) blocks.push(tag("昨日の一手", yesterday.nextAction));

  const today = components.flatMap((c) => {
    const text = componentToText(c, dateKey);
    return text ? [text] : [];
  });
  blocks.push(tag("今日の記録", today.join("\n\n"), ` 日付="${dateWithDay(dateKey)}"`));
  return blocks.join("\n\n");
}

const tag = (name: string, body: string, attrs = "") => `<${name}${attrs}>\n${body}\n</${name}>`;
const dateWithDay = (key: string) => `${key}（${weekdayJa(key)}）`;

/** 例: 2026-12-30（水） 評価3 / OK 6・NG 1 / NG: SNS（きっかけ: 暇だった） */
function recentRow(key: string, day: DayData | null | undefined, habitIds: string[]) {
  if (!day) return null;
  const answers = habitIds.flatMap((id) => {
    const value = day.values[id];
    return isAbstainValue(value) ? Object.values(value) : [];
  });
  const parts: string[] = [];
  if (day.evaluation?.score != null) parts.push(`評価${day.evaluation.score}`);
  if (answers.length > 0) {
    const ng = answers.filter((a) => !a.kept);
    parts.push(`OK ${answers.length - ng.length}・NG ${ng.length}`);
    if (ng.length > 0) {
      parts.push(`NG: ${ng.map((a) => a.name + note("きっかけ", a.trigger)).join("、")}`);
    }
  }
  return parts.length > 0 ? `${dateWithDay(key)} ${parts.join(" / ")}` : null;
}

const note = (label: string, text: string | undefined) =>
  text?.trim() ? `（${label}: ${text.trim()}）` : "";

function componentToText(c: ResolvedComponent, dateKey: string): string {
  if (c.type === "FIXED_MESSAGE") return "";
  if (c.type === "ABSTAIN") return habitsToText(c, dateKey);
  if (c.value === null) return "";
  if (c.type === "HABIT") {
    const done = (c.habit ?? []).map(
      (h) => `- [${(c.value as Record<string, boolean>)[h.id] ? "済" : "未"}] ${h.name}`,
    );
    return done.length > 0 ? `【${c.name}】\n${done.join("\n")}` : "";
  }
  const text = isShingitaiValue(c.value) ? shingitaiToText(c.value) : valueToPlainText(c.value);
  return text ? `【${c.name}】\n${text}` : "";
}

function habitsToText(c: ResolvedComponent, dateKey: string): string {
  const value = (c.value ?? {}) as AbstainValue;
  const items = habitsOn((c.config as AbstainConfig).items ?? [], value, dateKey);
  const known = new Set(items.map((it) => it.id));
  const rows = [
    ...items.map((it) => ({ id: it.id, name: it.cue ? `${it.cue} → ${it.name}` : it.name })),
    // 一覧から消した習慣も、その日に答えていれば含める。
    ...Object.entries(value).flatMap(([id, a]) => (known.has(id) ? [] : [{ id, name: a.name }])),
  ];
  if (rows.length === 0) return "";

  const answers = Object.values(value);
  const ok = answers.filter((a) => a.kept).length;
  const lines = rows.map(({ id, name }) => {
    const a = value[id];
    if (!a) return `- [未回答] ${name}`;
    const p = c.progress?.[id];
    const days = a.kept && p ? `（通算${p.count}日・連続${p.streak}日）` : "";
    return `- [${a.kept ? "OK" : "NG"}] ${name}${days}${a.kept ? "" : note("きっかけ", a.trigger)}${note("メモ", a.note)}`;
  });
  const rate = answers.length > 0 ? `（守った割合 ${Math.round((ok / answers.length) * 100)}%）` : "";
  return [
    `【${c.name}】回答 ${answers.length}/${rows.length}、OK ${ok}、NG ${answers.length - ok}${rate}`,
    ...lines,
  ].join("\n");
}
