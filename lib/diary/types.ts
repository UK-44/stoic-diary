import type { ComponentType } from "@/lib/generated/prisma/enums";

export type { ComponentType };

// --- コンポーネントの config（DiaryComponent.config） ---
export type FixedMessageConfig = { message?: string }; // 表示する固定文面
export type RichTextConfig = { placeholder?: string };
export type LabeledTextConfig = { groups: string[] }; // ラベル名の配列（例: ["Good","Bad"]）
export type CheckboxListConfig = { placeholder?: string }; // 項目追加欄のプレースホルダ

// --- 習慣（HABIT） ---
// 1 つの「習慣」コンポーネントの中に、複数の習慣（名前＋難易度）を持てる。
export type HabitDifficulty = "EASY" | "NORMAL" | "HARD";
export type HabitItem = {
  id: string; // 日次の達成状況を日をまたいで紐づけるための安定 ID
  name: string;
  difficulty: HabitDifficulty;
};
export type HabitConfig = { habits: HabitItem[] };
/** 難易度ごとの目標日数。 */
export const HABIT_TARGET_DAYS: Record<HabitDifficulty, number> = {
  EASY: 21,
  NORMAL: 66,
  HARD: 90,
};
export const HABIT_DIFFICULTY_LABEL: Record<HabitDifficulty, string> = {
  EASY: "簡単",
  NORMAL: "普通",
  HARD: "難しい",
};

// --- 心技体（SHINGITAI） ---
// 構成（心・技・体 × 詳細／今日やること／振り返り）と問いは固定。詳細の文面は DB（config）で管理し、画面からは変えない。
export type ShingitaiKey = "mind" | "skill" | "body";
export const SHINGITAI_PARTS: { key: ShingitaiKey; label: string; question: string }[] = [
  { key: "mind", label: "心", question: "動じずにいられたか？" },
  { key: "skill", label: "技", question: "自分との約束を守れたか？" },
  { key: "body", label: "体", question: "もう一歩、踏ん張れたか？" },
];
export type ShingitaiDetails = Record<ShingitaiKey, string>; // 詳細（毎日表示する文面・HTML）
export type ShingitaiConfig = { details?: Partial<ShingitaiDetails> };

/** 心・技・体それぞれの値を作る。 */
export function mapShingitai<T>(fn: (key: ShingitaiKey) => T): Record<ShingitaiKey, T> {
  return { mind: fn("mind"), skill: fn("skill"), body: fn("body") };
}

// --- 習慣の約束（ABSTAIN） ---
// 毎日守る「やること」「やらないこと」。画面では「習慣」と呼ぶ（目標日数つきの HABIT とは別）。
// 最初は「やらないこと」だけだったため、種類の名前は ABSTAIN のままにしている。
export type AbstainKind = "do" | "dont";
export const ABSTAIN_KINDS: { kind: AbstainKind; label: string }[] = [
  { kind: "do", label: "やること" },
  { kind: "dont", label: "やらないこと" },
];
/** kind が無いものは、「やること」に対応する前に登録した「やらないこと」。 */
export const abstainKind = (it: { kind?: AbstainKind }): AbstainKind => it.kind ?? "dont";
/** 表示順は、どの画面でも「やること」→「やらないこと」、その中は登録順。 */
export const sortByKind = <T extends { kind?: AbstainKind }>(items: T[]): T[] =>
  ABSTAIN_KINDS.flatMap(({ kind }) => items.filter((it) => abstainKind(it) === kind));
export type AbstainItem = {
  id: string; // 日をまたいで紐づけるための安定 ID
  kind?: AbstainKind;
  name: string;
  /** きっかけ。「起きたら」「スマホを触りたくなったら」など、いつ行うか。 */
  cue?: string;
  since: string; // いつからの約束か（YYYY-MM-DD）
  addedOn?: string; // アプリに登録した日（YYYY-MM-DD）
  formedOn?: string; // 身についたと答えた日。毎日の画面から外す
  notYetOn?: string; // 66 回を過ぎて「まだ」と答えた日
};
/** 習慣 1 件の、ある日の時点での進み具合（計算は lib/diary/progress.ts）。 */
export type AbstainProgress = {
  count: number; // OK の日数
  streak: number; // OK が途切れず続いている日数
  restarted: boolean; // 0 からやり直しているか（条件は lib/diary/restart.ts）
  ask: boolean; // 身についたかを問うか
};
export type AbstainConfig = { items?: AbstainItem[] };

// --- DiaryEntryValue.value（型ごとの入力値） ---
export type RichTextValue = string; // HTML
export type LabeledTextValue = Record<string, string>; // ラベル → HTML
export type CheckboxListItem = { text: string; checked: boolean };
export type CheckboxListValue = CheckboxListItem[]; // 毎日その場で追加する ToDo 配列
// （HABIT の型・定数は上部「習慣（HABIT）」セクションを参照）
export type HabitValue = Record<string, boolean>; // habitId → その日に達成したか
export type ShingitaiEntry = {
  todos: CheckboxListValue; // 今日やること
  reflection: RichTextValue; // 振り返り
};
export type ShingitaiValue = Record<ShingitaiKey, ShingitaiEntry>;
/** id → その日の答え。未回答は持たない。後で項目を変えても読めるよう、名前も一緒に残す。 */
export type AbstainValue = Record<
  string,
  {
    kind?: AbstainKind;
    name: string;
    kept: boolean;
    trigger: string; // 破ったきっかけ
    note?: string; // 任意の振り返りメモ
    at?: string; // 最初に答えた時刻（ISO）
  }
>;
export type ComponentValue =
  | RichTextValue
  | LabeledTextValue
  | CheckboxListValue
  | HabitValue
  | ShingitaiValue
  | AbstainValue;

/** 習慣 1 件の進捗（config の定義＋集計を描画用に解決したもの）。 */
export type HabitProgress = {
  id: string;
  name: string;
  difficulty: HabitDifficulty;
  targetDays: number;
  /** 選択日より前にチェックした日数（当日分は value 側で加味する）。 */
  checkedBefore: number;
};

/** 解決済みの 1 コンポーネント（描画に必要な情報を平坦化したもの） */
export type ResolvedComponent = {
  componentId: string;
  key: string;
  name: string;
  type: ComponentType;
  config:
    | RichTextConfig
    | LabeledTextConfig
    | FixedMessageConfig
    | CheckboxListConfig
    | HabitConfig
    | ShingitaiConfig
    | AbstainConfig;
  /** FIXED_MESSAGE の表示文面（overrides.message） */
  message: string | null;
  /** 既存エントリの入力値（なければ null） */
  value: ComponentValue | null;
  /** HABIT の各習慣の進捗（HABIT 以外は null） */
  habit: HabitProgress[] | null;
  /** ABSTAIN の各習慣の進み具合（習慣の id → 進み具合。ABSTAIN 以外は null） */
  progress: Record<string, AbstainProgress> | null;
};

/** ある日付に対して解決されたフォーム全体（＝ユーザーの項目一覧） */
export type ResolvedForm = {
  components: ResolvedComponent[];
};

/** ある日の記入内容（componentId → 入力値）。 */
export type DayData = {
  rating: number | null;
  values: Record<string, ComponentValue>;
};

/** Home の表示に必要なデータ一式（ある期間の全日付分）。 */
export type DiaryHomeData = {
  userId: string;
  /** サーバーが DB を読み始めた時刻（ms）。これ以前の保存は必ず反映されている。 */
  loadedAt: number;
  today: string;
  components: Pick<ResolvedComponent, "componentId" | "key" | "name" | "type" | "config">[];
  /** 記入済みの日付 key（全期間） */
  entryDates: string[];
  /** `${componentId}:${habitId}` → チェックした日付 key（全期間） */
  habitChecks: Record<string, string[]>;
  /** 習慣の id → 日付 key → その日の答え（全期間） */
  habitAnswers: Record<string, Record<string, { kept: boolean; at?: string }>>;
  /** 読み込んだ期間の日付 key → 記入内容（未記入の日は null） */
  days: Record<string, DayData | null>;
};

type AnyConfig =
  | RichTextConfig
  | LabeledTextConfig
  | FixedMessageConfig
  | CheckboxListConfig
  | HabitConfig
  | ShingitaiConfig
  | AbstainConfig;

export function emptyValueFor(
  type: ComponentType,
  config: AnyConfig,
): ComponentValue | null {
  switch (type) {
    case "RICH_TEXT":
      return "";
    case "LABELED_TEXT": {
      const groups = (config as LabeledTextConfig).groups ?? [];
      return Object.fromEntries(groups.map((g) => [g, ""]));
    }
    case "CHECKBOX_LIST":
      return [];
    case "HABIT":
    case "ABSTAIN":
      return {};
    case "SHINGITAI":
      return mapShingitai(() => ({ todos: [], reflection: "" }));
    case "FIXED_MESSAGE":
    default:
      return null;
  }
}

/** 旧フォーマット（配列ベース）も含め、型に応じた値へ正規化する。 */
export function normalizeValue(
  type: ComponentType,
  raw: unknown,
  config: AnyConfig,
): ComponentValue | null {
  if (type === "RICH_TEXT") {
    if (typeof raw === "string") return raw;
    if (Array.isArray(raw)) return arrayToHtml(raw); // 旧 BULLET_LIST
    return "";
  }
  if (type === "LABELED_TEXT") {
    const groups = (config as LabeledTextConfig).groups ?? [];
    const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    return Object.fromEntries(
      groups.map((g) => {
        const v = obj[g];
        if (typeof v === "string") return [g, v];
        if (Array.isArray(v)) return [g, arrayToHtml(v)]; // 旧 GROUPED_LIST
        return [g, ""];
      }),
    );
  }
  if (type === "CHECKBOX_LIST") return normalizeCheckboxList(raw);
  if (type === "SHINGITAI") {
    const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    return mapShingitai((key) => {
      const part = (obj[key] && typeof obj[key] === "object" ? obj[key] : {}) as Record<
        string,
        unknown
      >;
      return {
        todos: normalizeCheckboxList(part.todos),
        reflection: typeof part.reflection === "string" ? part.reflection : "",
      };
    });
  }
  if (type === "ABSTAIN") {
    const obj = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<
      string,
      Partial<Record<"kind" | "name" | "kept" | "trigger" | "note" | "at", unknown>> | null
    >;
    const out: AbstainValue = {};
    for (const [id, a] of Object.entries(obj)) {
      if (typeof a?.kept !== "boolean") continue;
      out[id] = {
        kind: a.kind === "do" ? "do" : "dont",
        name: typeof a.name === "string" ? a.name : "",
        kept: a.kept,
        trigger: typeof a.trigger === "string" ? a.trigger : "",
        ...(typeof a.note === "string" && a.note !== "" ? { note: a.note } : {}),
        ...(typeof a.at === "string" ? { at: a.at } : {}),
      };
    }
    return out;
  }
  if (type === "HABIT") {
    const obj = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<
      string,
      unknown
    >;
    const out: HabitValue = {};
    for (const [habitId, checked] of Object.entries(obj)) {
      if (checked === true) out[habitId] = true;
    }
    return out;
  }
  return null;
}

function normalizeCheckboxList(raw: unknown): CheckboxListValue {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((it): it is Record<string, unknown> => !!it && typeof it === "object")
    .map((it) => ({
      text: typeof it.text === "string" ? it.text : "",
      checked: it.checked === true,
    }));
}

/** 心技体の値かどうか（値だけを見て判定する。習慣は boolean、ラベル付きは文字列のマップ）。 */
export function isShingitaiValue(value: unknown): value is ShingitaiValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return SHINGITAI_PARTS.every(({ key }) => {
    const part = (value as Record<string, unknown>)[key];
    return !!part && typeof part === "object" && !Array.isArray(part);
  });
}

/** 習慣の約束の値かどうか（1 つも答えていない空の値は false）。 */
export function isAbstainValue(value: unknown): value is AbstainValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const answers = Object.values(value);
  return (
    answers.length > 0 &&
    answers.every((a) => !!a && typeof a === "object" && typeof a.kept === "boolean")
  );
}

function arrayToHtml(items: unknown[]): string {
  const lis = items
    .filter((s) => typeof s === "string" && s.trim() !== "")
    .map((s) => `<li><p>${escapeHtml(s as string)}</p></li>`) // TipTap の listItem は内部に paragraph を持つ
    .join("");
  return lis ? `<ul>${lis}</ul>` : "";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** エントリの値リストから、一覧表示用のプレビュー（最初の非空テキスト）を作る。 */
export function previewFromValues(values: { value: unknown }[]): string {
  for (const v of values) {
    const t = valueToPlainText(v.value as ComponentValue);
    if (t) return t;
  }
  return "";
}

/** リッチテキスト/ラベル付き/チェックボックスの値から、検索用のプレーンテキストを取り出す。 */
export function valueToPlainText(value: ComponentValue): string {
  if (Array.isArray(value)) {
    // CHECKBOX_LIST: 各項目のテキストを連結する。
    return value
      .map((it) => (it && typeof it === "object" ? it.text : ""))
      .filter((t) => t.trim() !== "")
      .join(" ");
  }
  if (isShingitaiValue(value)) {
    return SHINGITAI_PARTS.flatMap(({ key }) => [
      valueToPlainText(value[key].todos),
      valueToPlainText(value[key].reflection),
    ])
      .filter((t) => t !== "")
      .join(" ");
  }
  if (isAbstainValue(value)) {
    // 守った日まで並べると検索やプレビューが埋まるため、破ったものと、メモのあるものだけを出す。
    return Object.values(value)
      .filter((a) => !a.kept || a.note)
      .map((a) =>
        [a.kept ? "OK:" : "NG:", a.name, a.kept ? "" : a.trigger, a.note]
          .filter(Boolean)
          .join(" "),
      )
      .join(" ");
  }
  // HABIT: habitId → boolean のマップ。一覧プレビュー・検索には載せない。
  if (
    value &&
    typeof value === "object" &&
    Object.values(value).every((v) => typeof v === "boolean")
  ) {
    return "";
  }
  const html = typeof value === "string" ? value : Object.values(value).join(" ");
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
