"use client";

import { shiftDateKey, weekKeys } from "@/lib/date";
import { saveDiaryEntry } from "@/lib/diary/actions";
import type { EvaluateResult } from "@/lib/ai/evaluate-day";
import type { ComponentValue, DayData, DiaryHomeData } from "@/lib/diary/types";

/**
 * 日記データのクライアント側ストア。
 *
 * タブを開いている間モジュールとして生き続けるので、日付やページを切り替えても
 * 読み込み済みの日は通信なしで表示でき、自動保存も中断されない。
 * サーバー（SSR）では絶対に書き込まないこと（リクエスト間で共有されてしまうため、
 * 更新はイベントハンドラか effect からだけ行う）。
 */

export type SaveStatus = "idle" | "saving" | "saved" | "error";

type StoredDay = {
  data: DayData | null;
  /** この内容が最新だと分かっているサーバー時刻。未保存の編集がある間は Infinity。 */
  version: number;
  /** 手元の編集以外（別端末など）で内容が変わった回数。エディタを作り直す合図に使う。 */
  revision: number;
};

export type DiaryState = {
  meta: Omit<DiaryHomeData, "days"> | null;
  days: Record<string, StoredDay>;
  status: Record<string, SaveStatus>;
  /** AI 評価の状態（日付 key → 評価中、または失敗の理由）。 */
  evaluating: Record<string, { running: boolean; error: string | null }>;
  /** いま評価したばかりの日。講評を開いた状態で見せる。 */
  justEvaluated: string | null;
  loadError: boolean;
};

const EMPTY: DiaryState = {
  meta: null,
  days: {},
  status: {},
  evaluating: {},
  justEvaluated: null,
  loadError: false,
};
const SAVE_DELAY = 800;
/** 画面に戻ってきたとき、前回の取得からこれ以上経っていれば取り直す。 */
const REVALIDATE_AFTER = 15_000;

let state = EMPTY;
let lastFetchedAt = 0;
const listeners = new Set<() => void>();
const loading = new Map<string, Promise<void>>();

function setState(next: DiaryState) {
  if (next === state) return;
  state = next;
  listeners.forEach((l) => l());
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const getState = () => state;
export const getServerState = () => EMPTY;

// ---------- サーバーデータの取り込み ----------

/**
 * サーバーから届いたデータを取り込んだ状態を返す（純粋関数）。
 * 未保存の編集がある日と、手元の方が新しい日は上書きしない。
 */
export function mergeServerData(prev: DiaryState, data: DiaryHomeData): DiaryState {
  const base = prev.meta && prev.meta.userId !== data.userId ? EMPTY : prev;
  const { days: incoming, ...meta } = data;

  let days = base.days;
  for (const [key, day] of Object.entries(incoming)) {
    const current = base.days[key];
    if (current && current.version >= data.loadedAt) continue;
    if (days === base.days) days = { ...base.days };
    // 記入内容が同じなら、評価だけを取り込み、入力中のエディタは作り直さない。
    days[key] =
      current && isSame(current.data?.values, day?.values)
        ? {
            data: day && { ...day, values: current.data!.values },
            version: data.loadedAt,
            revision: current.revision,
          }
        : { data: day, version: data.loadedAt, revision: (current?.revision ?? -1) + 1 };
  }

  const newerMeta = !base.meta || base.meta.loadedAt < data.loadedAt;
  if (days === base.days && !newerMeta) return base;
  return { ...base, days, meta: newerMeta ? meta : base.meta };
}

export function receive(data: DiaryHomeData) {
  setState(mergeServerData(state, data));
}

/** キーの並び順を無視した比較（jsonb はオブジェクトのキー順を保持しないため）。 */
function isSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => k in b && isSame((a as never)[k], (b as never)[k]))
  );
}

/** その日を含む週と前後の週を、まだ手元に無ければ（force なら常に）取得する。 */
export function loadAround(dateKey: string, { force = false } = {}): Promise<void> {
  const week = weekKeys(dateKey);
  const edges = [shiftDateKey(week[0], -7), dateKey, shiftDateKey(week[0], 7)];
  if (!force && edges.every((key) => key in state.days)) return Promise.resolve();

  const inFlight = loading.get(week[0]);
  if (inFlight) return inFlight;

  const request = (async () => {
    try {
      const res = await fetch(`/api/diary?d=${dateKey}`);
      // 未ログインだと proxy が /login へ転送するため、転送も失敗として扱う。
      if (!res.ok || res.redirected) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as DiaryHomeData;
      lastFetchedAt = Date.now();
      setState({ ...mergeServerData(state, data), loadError: false });
    } catch (e) {
      console.error("日記データの取得に失敗しました", e);
      setState({ ...state, loadError: true });
    } finally {
      loading.delete(week[0]);
    }
  })();
  loading.set(week[0], request);
  return request;
}

/** 別端末での編集や日付の変わり目を取り込むため、しばらく経っていれば裏で取り直す。 */
export function revalidate(dateKey: string) {
  if (Date.now() - lastFetchedAt > REVALIDATE_AFTER) void loadAround(dateKey, { force: true });
}

// ---------- 編集と自動保存 ----------

type Pending = {
  /** 前回の保存以降に変更した項目 */
  dirty: Set<string>;
  /** まだサーバーに届いていない変更があるか（空の新規作成も含む） */
  changed: boolean;
  saving: boolean;
  /** 保存中に次の保存が要求されたか（完了後に続けて送る） */
  queued: boolean;
  timer?: ReturnType<typeof setTimeout>;
  /** 直近に始めた保存 */
  request?: Promise<void>;
};
const pendings = new Map<string, Pending>();

export type DayEdit = { values?: Record<string, ComponentValue> };

/** 編集を手元に反映し、最後の変更から 800ms 後に自動保存する（immediate なら即時）。 */
export function editDay(dateKey: string, edit: DayEdit, { immediate = false } = {}) {
  const current = state.days[dateKey];
  const pending: Pending =
    pendings.get(dateKey) ?? { dirty: new Set(), changed: false, saving: false, queued: false };
  pendings.set(dateKey, pending);
  pending.changed = true;
  Object.keys(edit.values ?? {}).forEach((id) => pending.dirty.add(id));

  const day = current?.data ?? { values: {}, evaluation: null };
  setState({
    ...state,
    days: {
      ...state.days,
      [dateKey]: {
        data: {
          values: { ...day.values, ...edit.values },
          evaluation: day.evaluation && { ...day.evaluation, stale: true },
        },
        version: Infinity,
        revision: current?.revision ?? 0,
      },
    },
  });

  clearTimeout(pending.timer);
  if (immediate) void save(dateKey);
  else pending.timer = setTimeout(() => void save(dateKey), SAVE_DELAY);
}

async function save(dateKey: string): Promise<void> {
  const pending = pendings.get(dateKey);
  const day = state.days[dateKey]?.data;
  if (!pending?.changed || !day) return pending?.request;
  // 同じ日の保存は追い越させず、完了後に残りの変更をまとめて送る。
  if (pending.saving) {
    pending.queued = true;
    return pending.request;
  }
  pending.request = send(dateKey, pending, day);
  return pending.request;
}

async function send(dateKey: string, pending: Pending, day: DayData) {
  clearTimeout(pending.timer);
  const sent = [...pending.dirty];
  pending.dirty = new Set();
  pending.changed = false;
  pending.saving = true;
  setStatus(dateKey, "saving");

  const result = await saveDiaryEntry({
    dateKey,
    values: sent.map((componentId) => ({ componentId, value: day.values[componentId] })),
  }).catch(() => ({ ok: false as const }));
  pending.saving = false;
  const queued = pending.queued;
  pending.queued = false;

  if (!result.ok) {
    // 次の編集・画面切替のときに、送れなかった分も含めて送り直す。
    sent.forEach((id) => pending.dirty.add(id));
    pending.changed = true;
    setStatus(dateKey, "error");
    return;
  }
  if (pending.changed) {
    // 保存中に編集が続いていた。デバウンス待ちならタイマーに任せる。
    if (queued) void save(dateKey);
    return;
  }
  pendings.delete(dateKey);
  const stored = state.days[dateKey];
  setState({
    ...state,
    days: { ...state.days, [dateKey]: { ...stored, version: result.savedAt } },
    status: { ...state.status, [dateKey]: "saved" },
  });
}

function setStatus(dateKey: string, status: SaveStatus) {
  setState({ ...state, status: { ...state.status, [dateKey]: status } });
}

/** デバウンス待ちの変更をすぐに保存する（アプリを閉じる・裏に回すとき用）。 */
export function flushSaves() {
  for (const dateKey of pendings.keys()) void save(dateKey);
}

// ---------- AI 評価 ----------

/** 待機中・進行中の保存をすべて終わらせる。保存できなければ false。 */
async function finishSaving(dateKey: string): Promise<boolean> {
  for (let pending = pendings.get(dateKey); pending; pending = pendings.get(dateKey)) {
    const inFlight = pending.saving; // 途中の保存が失敗しても、もう一度は送り直す
    await save(dateKey);
    if (!inFlight && state.status[dateKey] === "error") return false;
  }
  return true;
}

/** その日の記録を保存してから AI に評価させる。新しい評価が付いたら true。 */
export async function evaluate(dateKey: string): Promise<boolean> {
  if (state.evaluating[dateKey]?.running) return false;
  setEvaluating(dateKey, true);

  if (!(await finishSaving(dateKey))) {
    setEvaluating(dateKey, false, "日記を保存できなかったため、評価していません。");
    return false;
  }
  const evaluated = state.days[dateKey]?.data?.values;

  const result = await fetch("/api/diary/evaluation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dateKey }),
  })
    .then((res) => res.json() as Promise<EvaluateResult>)
    .catch(() => ({ ok: false as const, error: "通信できませんでした。もう一度押してください。" }));
  if (!result.ok) {
    setEvaluating(dateKey, false, result.error);
    return false;
  }

  setEvaluating(dateKey, false);
  const stored = state.days[dateKey];
  if (!stored?.data) return false;
  setState({
    ...state,
    justEvaluated: dateKey,
    days: {
      ...state.days,
      [dateKey]: {
        ...stored,
        // 待っている間に書き直していれば、評価は古い内容に対するもの。
        data: {
          ...stored.data,
          evaluation: { ...result.evaluation, stale: stored.data.values !== evaluated },
        },
        version: Math.max(stored.version, result.savedAt),
      },
    },
  });
  return true;
}

function setEvaluating(dateKey: string, running: boolean, error: string | null = null) {
  setState({ ...state, evaluating: { ...state.evaluating, [dateKey]: { running, error } } });
}

/** 評価した直後の表示を終える（別の日やページに移ったとき）。 */
export function clearJustEvaluated() {
  if (state.justEvaluated) setState({ ...state, justEvaluated: null });
}

/** テスト用: モジュールの状態を初期化する。 */
export function resetDiaryStore() {
  pendings.forEach((p) => clearTimeout(p.timer));
  pendings.clear();
  loading.clear();
  lastFetchedAt = 0;
  setState(EMPTY);
}
