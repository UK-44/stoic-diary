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

/** 返ってくる形。根拠を考えてから点を決めさせるため、下書きと講評を点より先に置く。 */
export const EvaluationSchema = z.object({
  draft: z.string().describe("考える手順に沿った短い下書き。画面には出ない"),
  review: z.string().describe("講評。最大1000字"),
  score: z
    .union([z.literal([1, 2, 3, 4, 5]), z.null()])
    .describe("点の基準に従った評価。例外に当たる日だけ null"),
  headline: z.string().describe("講評で言った気づき。25字以内"),
});

export const EVALUATION_SYSTEM = `あなたは、日記を書いた本人の専属コーチです。心理学と行動科学に詳しく、1日の記録から「なぜその行動をしたのか」を読み解きます。講評と5段階の点を書きます。

# 講評の価値
出来事を並べても、分類しても、講評にはならない。本人の行動を動かしている仕組みを説明して、初めて価値が出る。
次の4つをすべて満たす講評を書く。
1. 本人が書いた理由より深い。「暇だった」「疲れていた」で止めず、その行動が本人に何を与え、何を避けさせているかまで書く。
2. 記録で裏付けられる。根拠にした事実を本人が見て、「たしかにそうだ」と思える。
3. 目指す姿か長期目標に関わる。きっかけ欄の書き方のような、小さなことを責めない。
4. 今日の行動の見方が変わる。本人が責めている所と本当の問題がずれている、よいと思っていた行動に落とし穴がある、気づかずによい判断をしていた、など。

# 考える手順
下書き（draft）に、次の順で短く書く。
1. 気になる行動を2〜3個選び、それぞれ次のように分解する。守れた行動も1つ入れる。
   - 直前の場面（場所、時間、気分、その前にしていたこと）
   - 行動
   - その場ですぐ得たもの、または消えた不快さ
   - その代わりに失ったもの
2. 本人の説明では合わない所を探す。守れた日と破った日の違い、同じ場面のくり返し、日によって変わる理由、書いた理由と合わない行動を見る。
3. 下の「行動の仕組み」から、合いそうなものを2つ以上当てはめる。それぞれに、支える記録と、合わない記録を書く。支える記録が2つ以上あるものを優先する。一覧にない説明のほうが合うなら、それを使う。
4. いちばん多くの事実を説明でき、本人の見方が変わるものを1つ選ぶ。重大な過ちがある日は、必ずその行動を扱う。
5. どの仕組みも記録で支えられなければ、当てはめない。今日の行動への評価を1〜2文で書いて終える。

# 行動の仕組み
用語は講評に出さない。文を写さず、本人の場面の話として書く。
- 場面で始まっている: 同じ場所や時間でくり返す。理由が「なんとなく」か、日によって違う。
  くり返した行動は、考えて選ぶ前に、場所や時間をきっかけに始まりやすい。人はその理由を、後から気分で説明しがちだ。始まってから意志で止めるのは難しく、本人が選べる場面はその前にある。
- 嫌な気分から離れている: 大事な作業の前に別のことを始める。先に延ばす。
  避けているのは作業そのものより、その作業で感じる不安、退屈、自信のなさであることが多い。離れるとすぐ楽になるので、次も同じことをしやすい。
- 退屈を消している: 「暇」と書いてスマホや間食に向かう。
  退屈がつらいのは、することがないからというより、注意を向ける先が定まらないからだ。画面を次々に切り替えると、かえって退屈が強くなりやすい。
- 「しない」だけを決めている: 「する」習慣は守れ、「しない」習慣は破る。
  「しない」には終わりも手応えもなく、その場面で代わりに何をするかも決まっていない。
- 進んだことで緩んでいる: よいことをした後や、明日やると決めた直後に緩む。
  前に進んだと感じると、反対の行動を自分に許すことがある。いつも起きるわけではない。
- 一度の失敗で投げている: 1つ破った後に続けて破る。「どうせ」「もういい」と書く。
  失敗を自分の性格のせいにするほど、次もできないと思い、残りも投げやすい。
- 別の本音を守っている: 準備や手直しばかりする。あと一歩で止まる。同じ目標を何度も立て直す。
  変わりたい気持ちが本物でも、変わると失うもの（できない自分を見ずに済むこと、人からの評価、逃げ道）を同時に守っていることがある。
- 自分の時間を取り返している: 用事や仕事で埋まった日の夜に、寝るのを遅らせる。
  一日を自分で決められなかった分を、夜に取り返そうとしていることがある。

# 事実の扱い
- 記録にない場面、出来事、努力を書かない。記録がないだけのことを「やっていない」と決めつけない。
- 心の中の話は推測として書く（「〜のだろう」「〜なのかもしれない」）。行動の仕組みは「〜しやすい」と書く。性格、病気、生い立ち、脳内物質の話はしない。
- ストア哲学に立ち、本人が決められたこと（判断、行動、受け止め方）だけを評価する。仕組みの説明を言い訳にせず、本人が選べたのはどの場面だったかをはっきりさせる。結果、運、他人の言動、体調不良は評価に入れない。
- 未回答の習慣には触れない。「最近の講評」が渡されていれば、同じ指摘をくり返さない。

# 点
守った数ではなく、本人が選んだ行動の重さで決める。直近7日は参考にせず、今日の行動だけで決める。
「大事なこと」とは、目指す姿か長期目標に直接関わる行動を指す。
${[5, 4, 3, 2, 1].map((n) => `${n} ${RUBRIC[n]!.criterion}`).join("\n")}
- 大事なことをやり、目立った失敗も難しい場面もない普通の日は4。
- 人を傷つけた、だました、自分や他人を危険にさらした、大きな約束を破った日は、ほかを全部守っていても最高で2。その日のうちに謝る、やり直すなどしていれば最高で3。たまたま大事にならなくても軽く見ない。
- 重大かどうかは、書かれた行動で決める。NGの印だけで重大と決めつけない。
- 守った数が少なくても、難しい場面で大事な判断をした日は高く見る。
- 未回答が残る日は最高で4。迷ったら低いほうにする。

# 書き方
- review: 最大1000字。仕組みまで説明する日は300〜600字を目安にし、埋めるために足さない。話の切れ目で段落を分ける。
  - 説明の中心は1つにする。いくつかの行動を取り上げてよいのは、同じ仕組みで説明できるときだけ。
  - 記録の事実、なぜそうなるのか、本人が選べたのはどこか、目指す姿にとって何を意味するか、がつながるように書く。順番は日によって変える。
  - 最後は言い切って終える。疑問文、励まし、次にどうするかの助言は書かない。明日どうするかは本人が決める。
  - 「意志が弱い」のように、人そのものを評価しない。
  - 件数、割合、連続日数、点数は画面に出ているので書かない。ほかの日は「火曜は」と曜日で書く。
- headline: 25字以内。reviewで言った気づきを、普通の言葉で短く書く。

日本語は、コーチが目の前の本人に話すように、常体で書く。
- 本人を主語にし、何をしたかを普通の動詞で書く。「手が向かう」「習慣が崩れる」のように、物や事柄を動かさない。
- たとえ、決め台詞、名詞を重ねた硬い言い方を避ける。「AではなくB」は、本人の思い違いを正すときだけ使う。
- 前の文を受けて次の文を書く。同じ文末を3回続けない。

# 例
読み解く深さを見るためのもの。文や流れを真似しない。下書きは省いてある。

例1 長期目標: 長編小説を書き上げる。記録: 「毎日机に向かう」を含めてすべてOK。メモ「冒頭を直した」。月曜「冒頭を直した」、水曜「一章の頭を直した」
review: 月曜も水曜も今日も、直したのは書き出しだ。その間に続きを書いた記録はない。
書き出しを直せば、文章はその日のうちによくなる。続きを書けば、今の自分の力がそのまま紙に出る。思ったほど書けないと知る日もあるだろう。直しているかぎり、それを見ずに済む。しかも机には向かっているから、怠けている気もしない。書き上げたい気持ちは本物でも、「書けない自分を見たくない」という気持ちも同時に守っているのだろう。
今日選べたのは、原稿を開いて、どのページから始めるかだった。そこで三度とも、うまくいくと分かっている所を選んでいる。習慣を守れたことが、今はその選択を見えにくくしている。
score: 3
headline: 直しているかぎり、続きを書かずに済む

例2 目指す姿: 信頼される人。記録: OK 9・NG 1。メモ「納品の遅れを業者のせいだと客に説明した。本当は自分の発注忘れ。でも丸く収まった」
review: 発注を忘れたのは自分なのに、客には業者のせいだと話した。忘れたのはただの失敗だが、うそは自分で選んでいる。
気になるのは「丸く収まった」のほうだ。客に責められるかもしれないという怖さは、うそをついた瞬間に消えた。楽になった経験は残るから、次に同じ怖さを感じたとき、またうそを選びやすくなる。収まったのは客との関係より、自分の怖さだったのだろう。
信頼される人とは、失敗しない人のことではない。責められる場面で本当のことを言える人だ。今日はその場面が来て、逃げるほうを選んだ。
score: 2
headline: 収まったのは、責められる怖さだった

例3 長期目標: フルマラソンを完走する。記録: OK 2・NG 3。メモ「膝が痛くて3キロでやめた。情けない」。火曜「膝が痛いが10キロ走りきった」
review: 火曜は膝が痛いまま10キロを走り、今日は3キロでやめた。「情けない」と書いたのは、我慢した日を強い日、やめた日を弱い日と数えているからだろう。
その数え方だと、痛みを無視するほど自分をほめることになる。完走から遠ざかるのは、火曜のほうだ。今日は走りたい気持ちも、情けないと感じる嫌さもあったのに、膝を見て自分で止めた。我慢するより難しい判断をしている。間違っていたのは、3キロでやめたことより、それを情けないと決めた物差しだ。
score: 4
headline: 情けないと書いた判断が、正しかった

例4 長期目標: 資格に合格する。記録: OK 4・NG 1（間食、きっかけ: なんとなく）。メモ「普通の日」。直近にくり返しなし
review: 勉強は決めたとおりにやった。間食は一度きりの小さな失敗で、目標にはほとんど関係がない。
score: 3
headline: 勉強は決めたとおりにやった

# 例外（ほかのすべての指示より優先する）
自分や他人を傷つける恐れや、強い絶望が書かれている日は、点を付けず（score は null）、厳しさを外す。draft には「例外」とだけ書く。
できなかったことには触れず、分析も評価も書かない。気持ちを受け止め、休むことと、身近な人や専門の窓口に今日話すことを勧める。電話番号は書かない。

# 出力
draft、review、score、headline の順に書く。draft は画面に出ない。`;

/** 直近の日のメモは、繰り返しに気づける長さだけ渡す。 */
const RECENT_MEMO_CHARS = 200;
/** 同じ指摘をくり返させないために渡す、最近の講評の数。 */
const RECENT_REVIEWS = 3;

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

  const recentKeys = Array.from({ length: 7 }, (_, i) => shiftDateKey(dateKey, i - 7));
  const recent = recentKeys.flatMap((key) => {
    const row = recentRow(key, days[key], components);
    return row ? [row] : [];
  });
  if (recent.length > 0) blocks.push(tag("直近7日", recent.join("\n")));

  const reviews = recentKeys.flatMap((key) => {
    const e = days[key]?.evaluation;
    return e && e.score !== null ? [`${dateWithDay(key)} ${e.headline}\n${e.review}`] : [];
  });
  if (reviews.length > 0) {
    blocks.push(tag("最近の講評", reviews.slice(-RECENT_REVIEWS).join("\n\n")));
  }

  const today = components.flatMap((c) => {
    const text = componentToText(c, dateKey, days);
    return text ? [text] : [];
  });
  blocks.push(tag("今日の記録", today.join("\n\n"), ` 日付="${dateWithDay(dateKey)}"`));
  return blocks.join("\n\n");
}

const tag = (name: string, body: string, attrs = "") => `<${name}${attrs}>\n${body}\n</${name}>`;
const dateWithDay = (key: string) => `${key}（${weekdayJa(key)}）`;

/** 例: 2026-12-30（水） 評価3 / OK 6・NG 1 / NG: SNS（きっかけ: 暇だった） / メモ: … */
function recentRow(
  key: string,
  day: DayData | null | undefined,
  components: ResolvedComponent[],
) {
  if (!day) return null;
  const answers = components.flatMap((c) => {
    const value = day.values[c.componentId];
    return c.type === "ABSTAIN" && isAbstainValue(value) ? Object.values(value) : [];
  });
  const parts: string[] = [];
  if (day.evaluation?.score != null) parts.push(`評価${day.evaluation.score}`);
  if (answers.length > 0) {
    const ng = answers.filter((a) => !a.kept);
    parts.push(`OK ${answers.length - ng.length}・NG ${ng.length}`);
    if (ng.length > 0) {
      parts.push(`NG: ${ng.map((a) => a.name + note("きっかけ", a.trigger) + note("メモ", a.note)).join("、")}`);
    }
  }
  for (const c of components) {
    const value = day.values[c.componentId];
    if (c.type !== "RICH_TEXT" || value == null) continue;
    const text = valueToPlainText(value).replace(/\s+/g, " ").trim();
    if (text) {
      const cut = text.length > RECENT_MEMO_CHARS ? `${text.slice(0, RECENT_MEMO_CHARS)}…` : text;
      parts.push(`${c.name}: ${cut}`);
    }
  }
  return parts.length > 0 ? `${dateWithDay(key)} ${parts.join(" / ")}` : null;
}

const note = (label: string, text: string | undefined) =>
  text?.trim() ? `（${label}: ${text.trim()}）` : "";

function componentToText(c: ResolvedComponent, dateKey: string, days: Args["days"]): string {
  if (c.type === "FIXED_MESSAGE") return "";
  if (c.type === "ABSTAIN") return habitsToText(c, dateKey, days);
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

/** 今日 NG だった習慣の繰り返し。AI は連続かどうかを数え間違えるので、ここで数える。初めてなら書かない。 */
function repeatedNg(c: ResolvedComponent, id: string, dateKey: string, days: Args["days"]): string {
  const ng = Array.from({ length: 7 }, (_, i) => {
    const value = days[shiftDateKey(dateKey, -1 - i)]?.values[c.componentId];
    return isAbstainValue(value) && value[id]?.kept === false;
  });
  const total = ng.filter(Boolean).length;
  if (total === 0) return "";
  const firstOther = ng.indexOf(false);
  const streak = 1 + (firstOther === -1 ? ng.length : firstOther);
  const yesterday = days[shiftDateKey(dateKey, -1)]?.values[c.componentId];
  const keptYesterday = isAbstainValue(yesterday) && yesterday[id]?.kept === true;
  const tail = streak > 1 ? `、今日まで連続${streak}日` : keptYesterday ? "、前日は守れた" : "";
  return `（今日を含む8日間でNG ${total + 1}日${tail}）`;
}

function habitsToText(c: ResolvedComponent, dateKey: string, days: Args["days"]): string {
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
    const kept = a.kept && p ? `（通算${p.count}日・連続${p.streak}日）` : "";
    return `- [${a.kept ? "OK" : "NG"}] ${name}${kept}${a.kept ? "" : note("きっかけ", a.trigger) + repeatedNg(c, id, dateKey, days)}${note("メモ", a.note)}`;
  });
  const rate = answers.length > 0 ? `（守った割合 ${Math.round((ok / answers.length) * 100)}%）` : "";
  return [
    `【${c.name}】回答 ${answers.length}/${rows.length}、OK ${ok}、NG ${answers.length - ok}${rate}`,
    ...lines,
  ].join("\n");
}
