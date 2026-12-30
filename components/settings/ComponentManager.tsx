"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createComponent,
  deleteComponent,
  moveComponent,
  reorderComponents,
  updateComponent,
} from "@/lib/settings/actions";
import {
  ABSTAIN_KINDS,
  abstainKind,
  HABIT_DIFFICULTY_LABEL,
  HABIT_TARGET_DAYS,
  type AbstainItem,
  type AbstainKind,
  type ComponentType,
  type HabitDifficulty,
  type HabitItem,
} from "@/lib/diary/types";
import { todayKey } from "@/lib/date";
import { arrangeComponents, isRetired } from "@/lib/diary/fixed";
import { HABIT_GOAL, isActive, MAX_ACTIVE_HABITS } from "@/lib/diary/progress";
import { MAX_DAYS_WITHOUT_OK } from "@/lib/diary/restart";
import { RichTextEditor } from "@/components/diary/fields/RichTextEditor";

/** 固定メッセージ用のリッチテキスト入力欄（markdown 装飾・YouTube 埋め込み可）。 */
function FixedMessageEditor({
  value,
  onChange,
  editorKey,
}: {
  value: string;
  onChange: (html: string) => void;
  editorKey?: string | number;
}) {
  return (
    <div className="field">
      <RichTextEditor
        key={editorKey}
        value={value}
        placeholder="表示する固定メッセージ（見出し・箇条書き・YouTube URL も可）"
        onChange={onChange}
      />
    </div>
  );
}

export type ComponentRow = {
  id: string;
  key: string;
  name: string;
  type: ComponentType;
  placeholder: string;
  groups: string[];
  message: string;
  habits: HabitItem[];
  items: AbstainItem[];
};

// テンプレ（種類）は固定。名前と並び順はユーザーが決める。不要なら削除する。
const TEMPLATES: { type: ComponentType; label: string; hint: string }[] = [
  { type: "RICH_TEXT", label: "フリー", hint: "自由記述（箇条書き・太字など）" },
  { type: "LABELED_TEXT", label: "ラベル付き", hint: "見出しに紐づく入力（例: Good / Bad）" },
  { type: "CHECKBOX_LIST", label: "チェックリスト", hint: "その日の項目を追加してチェック" },
  { type: "FIXED_MESSAGE", label: "固定メッセージ", hint: "毎日表示する自分宛のメッセージ" },
];
const TYPE_LABEL: Record<ComponentType, string> = {
  RICH_TEXT: "フリー",
  LABELED_TEXT: "ラベル付き",
  CHECKBOX_LIST: "チェックリスト",
  HABIT: "目標日数つき",
  SHINGITAI: "心技体",
  ABSTAIN: "習慣",
  FIXED_MESSAGE: "固定メッセージ",
};
const DIFFICULTIES: HabitDifficulty[] = ["EASY", "NORMAL", "HARD"];

/** 難易度を 3 段階のボタンで選ぶ。 */
function DifficultyPicker({
  value,
  onChange,
}: {
  value: HabitDifficulty;
  onChange: (next: HabitDifficulty) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {DIFFICULTIES.map((d) => (
        <button
          key={d}
          type="button"
          onClick={() => onChange(d)}
          aria-pressed={value === d}
          className="choice p-2 text-center text-xs"
        >
          <div>{HABIT_DIFFICULTY_LABEL[d]}</div>
          <div className="mt-0.5 opacity-70">{HABIT_TARGET_DAYS[d]}日</div>
        </button>
      ))}
    </div>
  );
}

function newHabit(): HabitItem {
  return { id: crypto.randomUUID(), name: "", difficulty: "NORMAL" };
}

/** 1 つの習慣コンポーネント内の、複数の習慣（名前＋難易度）を編集する。 */
function HabitsEditor({
  value,
  onChange,
}: {
  value: HabitItem[];
  onChange: (next: HabitItem[]) => void;
}) {
  const habits = value;

  const update = (i: number, patch: Partial<HabitItem>) =>
    onChange(habits.map((h, idx) => (idx === i ? { ...h, ...patch } : h)));
  const remove = (i: number) => onChange(habits.filter((_, idx) => idx !== i));

  return (
    <div className="flex flex-col gap-3">
      {habits.map((h, i) => (
        <div key={h.id} className="flex flex-col gap-2 rounded-lg bg-zinc-800 p-3">
          <div className="flex items-center gap-2">
            <input
              value={h.name}
              onChange={(e) => update(i, { name: e.target.value })}
              placeholder="習慣名（例: 毎朝ストレッチ）"
              className={`flex-1 ${inputCls}`}
            />
            {habits.length > 1 && (
              <button
                type="button"
                onClick={() => remove(i)}
                aria-label="この習慣を削除"
                className="shrink-0 px-1 text-zinc-600 hover:text-zinc-300"
              >
                ✕
              </button>
            )}
          </div>
          <DifficultyPicker
            value={h.difficulty}
            onChange={(d) => update(i, { difficulty: d })}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...habits, newHabit()])}
        className="self-start text-xs text-zinc-400 hover:text-zinc-100"
      >
        ＋ 習慣を追加
      </button>
    </div>
  );
}

export function ComponentManager({ components }: { components: ComponentRow[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  // 追加フォーム
  const [type, setType] = useState<ComponentType>("RICH_TEXT");
  const [name, setName] = useState("");
  const [placeholder, setPlaceholder] = useState("");
  const [groups, setGroups] = useState("Good, Bad");
  const [fixedMsg, setFixedMsg] = useState("");
  // 追加成功後にリッチテキスト欄を作り直して空に戻すためのキー。
  const [createNonce, setCreateNonce] = useState(0);

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, ok = "保存しました") {
    setMessage(null);
    startTransition(async () => {
      const r = await fn();
      setMessage(r.ok ? ok : r.error ?? "失敗しました");
      if (r.ok) router.refresh();
    });
  }

  // ドラッグ並び替え用のローカル順序。作成/削除でサーバ側が変わったら同期する
  // （props 変更時に描画中へ反映する React 公式パターン。effect は使わない）。
  const { fixed, custom } = arrangeComponents(components);
  const [items, setItems] = useState(custom);
  const [syncedFrom, setSyncedFrom] = useState(components);
  if (syncedFrom !== components) {
    setSyncedFrom(components);
    setItems(custom);
  }
  const dragId = useRef<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  function handleDragStart(id: string) {
    dragId.current = id;
    setDraggingId(id);
  }
  // ドラッグ中のホバー先へ即時に並べ替える（楽観更新）。
  function handleDragEnter(overId: string) {
    const fromId = dragId.current;
    if (!fromId || fromId === overId) return;
    setItems((prev) => {
      const from = prev.findIndex((c) => c.id === fromId);
      const to = prev.findIndex((c) => c.id === overId);
      if (from < 0 || to < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }
  function handleDragEnd() {
    dragId.current = null;
    setDraggingId(null);
    const ids = items.map((c) => c.id);
    // 並びが変わっていなければ保存しない。
    if (ids.join() === custom.map((c) => c.id).join()) return;
    run(() => reorderComponents([...fixed.map((c) => c.id), ...ids]), "並び替えました");
  }

  function handleCreate() {
    run(
      () =>
        createComponent(type, {
          name,
          placeholder:
            type === "RICH_TEXT" || type === "CHECKBOX_LIST" ? placeholder : undefined,
          groups: type === "LABELED_TEXT" ? splitGroups(groups) : undefined,
          message: type === "FIXED_MESSAGE" ? fixedMsg : undefined,
        }),
      "追加しました",
    );
    setName("");
    setFixedMsg("");
    setCreateNonce((n) => n + 1);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* 固定の流れ（名前・並び順は変えられない。目指す姿と心技体の詳細は DB で管理する） */}
      <div className="flex flex-col gap-2">
        <h3 className="text-sm">固定の流れ</h3>
        <ol className="flex flex-col gap-2">
          <FixedRow name="目指す姿" />
          <FixedRow name="長期目標">
            <Link href="/settings/account" className="text-xs text-zinc-400 hover:text-zinc-100">
              設定
            </Link>
          </FixedRow>
          <FixedRow name="総合評価" />
          {fixed.filter((c) => !isRetired(c.key)).map((c) =>
            c.type === "FIXED_MESSAGE" || c.type === "ABSTAIN" ? (
              <EditableFixedRow key={c.id} component={c} onRun={run} disabled={isPending} />
            ) : (
              <FixedRow key={c.id} name={c.name} />
            ),
          )}
        </ol>
      </div>

      {/* 追加 */}
      <div className="panel flex flex-col gap-3">
        <h3 className="text-sm">項目を追加</h3>
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            {TEMPLATES.map((t) => (
              <button
                key={t.type}
                type="button"
                onClick={() => setType(t.type)}
                aria-pressed={type === t.type}
                className="choice p-3 text-left text-xs"
              >
                <div>{t.label}</div>
                <div className="mt-0.5 opacity-70">{t.hint}</div>
              </button>
            ))}
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="項目名（例: 今日にかける想い）"
            className={inputCls}
          />
          {(type === "RICH_TEXT" || type === "CHECKBOX_LIST") && (
            <input
              value={placeholder}
              onChange={(e) => setPlaceholder(e.target.value)}
              placeholder={
                type === "CHECKBOX_LIST"
                  ? "項目追加欄のプレースホルダ（任意）"
                  : "プレースホルダ（任意）"
              }
              className={inputCls}
            />
          )}
          {type === "LABELED_TEXT" && (
            <input
              value={groups}
              onChange={(e) => setGroups(e.target.value)}
              placeholder="ラベル（カンマ区切り 例: Good, Bad）"
              className={inputCls}
            />
          )}
          {type === "FIXED_MESSAGE" && (
            <FixedMessageEditor
              value={fixedMsg}
              onChange={setFixedMsg}
              editorKey={createNonce}
            />
          )}
        </div>
        <button onClick={handleCreate} disabled={isPending} className={btnPrimary}>
          追加
        </button>
      </div>

      {/* 一覧（グリップをドラッグして並び替え。▲▼ でも移動可） */}
      <div className="flex flex-col gap-2">
        {items.map((c, i) => (
          <ComponentItem
            key={c.id}
            component={c}
            isFirst={i === 0}
            isLast={i === items.length - 1}
            onRun={run}
            disabled={isPending}
            typeLabel={TYPE_LABEL[c.type]}
            isDragging={draggingId === c.id}
            onDragStart={() => handleDragStart(c.id)}
            onDragEnter={() => handleDragEnter(c.id)}
            onDragEnd={handleDragEnd}
          />
        ))}
      </div>

      {message && <p className="text-sm text-zinc-400">{message}</p>}
    </div>
  );
}

function FixedRow({ name, children }: { name: string; children?: React.ReactNode }) {
  return (
    <li className="panel flex items-center justify-between gap-2 text-sm">
      <span>{name}</span>
      {children}
    </li>
  );
}

const ABSTAIN_EXAMPLE: Record<AbstainKind, { cue: string; name: string }> = {
  do: { cue: "いつ（例: 朝起きたら）", name: "例: 10分走る" },
  dont: { cue: "いつ（例: 寝る前にスマホを触りたくなったら）", name: "例: 寝室に持ち込まない" },
};

/** 習慣（やること・やらないこと）を 1 行ずつ編集する。 */
function AbstainEditor({
  value,
  onChange,
}: {
  value: AbstainItem[];
  onChange: (next: AbstainItem[]) => void;
}) {
  const update = (id: string, patch: Partial<AbstainItem>) =>
    onChange(value.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  const add = (kind: AbstainKind) => {
    const today = todayKey();
    const item = { id: crypto.randomUUID(), kind, name: "", since: today, addedOn: today };
    onChange([...value, item]);
  };
  // 身についた習慣は Review に記録として残し、ここでは扱わない。
  const active = value.filter(isActive);

  return (
    <div className="flex flex-col gap-6 pb-3">
      {ABSTAIN_KINDS.map(({ kind, label }) => (
        <section key={kind} aria-label={label} className="flex flex-col gap-2">
          <h4 className="text-xs text-zinc-400">{label}</h4>
          {active
            .filter((it) => abstainKind(it) === kind)
            .map((it) => (
              <div key={it.id} className="flex items-start gap-2 pb-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <input
                    value={it.cue ?? ""}
                    onChange={(e) => update(it.id, { cue: e.target.value })}
                    placeholder={ABSTAIN_EXAMPLE[kind].cue}
                    className={inputCls}
                  />
                  <input
                    value={it.name}
                    onChange={(e) => update(it.id, { name: e.target.value })}
                    placeholder={ABSTAIN_EXAMPLE[kind].name}
                    className={inputCls}
                  />
                  <label className="flex items-center gap-2 text-xs text-zinc-500">
                    <input
                      type="date"
                      value={it.since}
                      onChange={(e) => update(it.id, { since: e.target.value })}
                      className="field text-zinc-300"
                    />
                    から
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => onChange(value.filter((v) => v.id !== it.id))}
                  aria-label={`この${label}を削除`}
                  className="flex size-11 shrink-0 items-center justify-center text-zinc-600 hover:text-zinc-300"
                >
                  ✕
                </button>
              </div>
            ))}
          {active.length < MAX_ACTIVE_HABITS && (
            <button type="button" onClick={() => add(kind)} className="btn-quiet self-start">
              {`＋ ${label}を追加`}
            </button>
          )}
        </section>
      ))}
      <p className="text-xs leading-relaxed text-zinc-500">
        同時に取り組めるのは、合わせて{MAX_ACTIVE_HABITS}つまでです。OK の日数を数え、{HABIT_GOAL}
        日で身についたかを確かめます。2日続けて答えないか、{MAX_DAYS_WITHOUT_OK}日間 OK が無いと、0に戻ります。
      </p>
    </div>
  );
}

/** 固定の項目のうち、中身だけは編集できるもの（座右の銘の言葉・習慣の一覧）。 */
function EditableFixedRow({
  component,
  onRun,
  disabled,
}: {
  component: ComponentRow;
  onRun: (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) => void;
  disabled: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState(component.message);
  const [items, setItems] = useState(component.items);
  const isAbstain = component.type === "ABSTAIN";

  return (
    <li className="panel flex flex-col gap-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span>{component.name}</span>
        <button
          onClick={() => setEditing((v) => !v)}
          aria-label={`${component.name}を${editing ? "閉じる" : "編集"}`}
          className="text-xs text-zinc-400 hover:text-zinc-100"
        >
          {editing ? "閉じる" : "編集"}
        </button>
      </div>
      {editing && (
        <>
          {isAbstain ? (
            <AbstainEditor value={items} onChange={setItems} />
          ) : (
            <FixedMessageEditor value={message} onChange={setMessage} />
          )}
          <button
            onClick={() =>
              onRun(() =>
                updateComponent(component.id, {
                  name: component.name,
                  ...(isAbstain ? { items } : { message }),
                }),
              )
            }
            disabled={disabled}
            className={btnPrimary}
          >
            更新
          </button>
        </>
      )}
    </li>
  );
}

function ComponentItem({
  component,
  isFirst,
  isLast,
  onRun,
  disabled,
  typeLabel,
  isDragging,
  onDragStart,
  onDragEnter,
  onDragEnd,
}: {
  component: ComponentRow;
  isFirst: boolean;
  isLast: boolean;
  onRun: (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) => void;
  disabled: boolean;
  typeLabel: string;
  isDragging: boolean;
  onDragStart: () => void;
  onDragEnter: () => void;
  onDragEnd: () => void;
}) {
  const [editing, setEditing] = useState(false);
  // グリップを掴んだ時だけ行をドラッグ可能にする（入力欄の選択を妨げない）。
  const [armed, setArmed] = useState(false);
  const [name, setName] = useState(component.name);
  const [placeholder, setPlaceholder] = useState(component.placeholder);
  const [groups, setGroups] = useState(component.groups.join(", "));
  const [fixedMsg, setFixedMsg] = useState(component.message);
  const [habits, setHabits] = useState<HabitItem[]>(() =>
    component.habits.length > 0 ? component.habits : [newHabit()],
  );

  function handleDelete() {
    if (
      !window.confirm(
        `「${component.name}」を削除します。\nこの項目に紐づく日記の入力データもすべて削除されます。よろしいですか？`,
      )
    )
      return;
    onRun(() => deleteComponent(component.id), "削除しました");
  }

  return (
    <div
      draggable={armed}
      onDragStart={onDragStart}
      onDragEnter={onDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragEnd={() => {
        setArmed(false);
        onDragEnd();
      }}
      className={`panel ${
        isDragging ? "opacity-40" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {/* ドラッグ用グリップ */}
          <span
            role="button"
            aria-label="ドラッグして並び替え"
            onMouseDown={() => setArmed(true)}
            onTouchStart={() => setArmed(true)}
            className="cursor-grab select-none px-1 text-zinc-600 hover:text-zinc-300 active:cursor-grabbing"
          >
            ⠿
          </span>
          <div className="flex flex-col">
            <button
              onClick={() => onRun(() => moveComponent(component.id, "up"))}
              disabled={disabled || isFirst}
              aria-label="上へ"
              className="text-zinc-500 hover:text-zinc-100 disabled:opacity-30"
            >
              ▲
            </button>
            <button
              onClick={() => onRun(() => moveComponent(component.id, "down"))}
              disabled={disabled || isLast}
              aria-label="下へ"
              className="text-zinc-500 hover:text-zinc-100 disabled:opacity-30"
            >
              ▼
            </button>
          </div>
          <div className="flex flex-col">
            <span>{component.name}</span>
            <span className="text-xs text-zinc-500">{typeLabel}</span>
          </div>
        </div>
        <div className="flex gap-3 text-xs">
          <button onClick={() => setEditing((v) => !v)} className="text-zinc-400 hover:text-zinc-100">
            {editing ? "閉じる" : "編集"}
          </button>
          <button
            onClick={handleDelete}
            disabled={disabled}
            className="text-red-400 hover:text-red-300"
          >
            削除
          </button>
        </div>
      </div>

      {editing && (
        <div className="mt-3 flex flex-col gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="項目名" className={inputCls} />
          {(component.type === "RICH_TEXT" || component.type === "CHECKBOX_LIST") && (
            <input value={placeholder} onChange={(e) => setPlaceholder(e.target.value)} placeholder="プレースホルダ" className={inputCls} />
          )}
          {component.type === "LABELED_TEXT" && (
            <input value={groups} onChange={(e) => setGroups(e.target.value)} placeholder="ラベル（カンマ区切り）" className={inputCls} />
          )}
          {component.type === "FIXED_MESSAGE" && (
            <FixedMessageEditor value={fixedMsg} onChange={setFixedMsg} />
          )}
          {component.type === "HABIT" && (
            <HabitsEditor value={habits} onChange={setHabits} />
          )}
          <button
            onClick={() =>
              onRun(() =>
                updateComponent(component.id, {
                  name,
                  placeholder:
                    component.type === "RICH_TEXT" || component.type === "CHECKBOX_LIST"
                      ? placeholder
                      : undefined,
                  groups: component.type === "LABELED_TEXT" ? splitGroups(groups) : undefined,
                  message: component.type === "FIXED_MESSAGE" ? fixedMsg : undefined,
                  habits: component.type === "HABIT" ? habits : undefined,
                }),
              )
            }
            disabled={disabled}
            className={btnPrimary}
          >
            更新
          </button>
        </div>
      )}
    </div>
  );
}

function splitGroups(s: string): string[] {
  return s.split(",").map((g) => g.trim()).filter((g) => g !== "");
}

const inputCls =
  "field";
const btnPrimary =
  "self-start btn";
