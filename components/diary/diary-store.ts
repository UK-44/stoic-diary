"use client";

import { shiftDateKey, weekKeys } from "@/lib/date";
import { saveDiaryEntry } from "@/lib/diary/actions";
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
  loadError: boolean;
};

const EMPTY: DiaryState = { meta: null, days: {}, status: {}, loadError: false };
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
    days[key] =
      current && isSame(current.data, day)
        ? { ...current, version: data.loadedAt }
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
  /** まだサーバーに届いていない変更があるか（総合評価だけの変更や空の新規作成も含む） */
  changed: boolean;
  saving: boolean;
  /** 保存中に次の保存が要求されたか（完了後に続けて送る） */
  queued: boolean;
  timer?: ReturnType<typeof setTimeout>;
};
const pendings = new Map<string, Pending>();

export type DayEdit = { rating?: number | null; values?: Record<string, ComponentValue> };

/** 編集を手元に反映し、最後の変更から 800ms 後に自動保存する（immediate なら即時）。 */
export function editDay(dateKey: string, edit: DayEdit, { immediate = false } = {}) {
  const current = state.days[dateKey];
  const pending: Pending =
    pendings.get(dateKey) ?? { dirty: new Set(), changed: false, saving: false, queued: false };
  pendings.set(dateKey, pending);
  pending.changed = true;
  Object.keys(edit.values ?? {}).forEach((id) => pending.dirty.add(id));

  const day = current?.data ?? { rating: null, values: {} };
  setState({
    ...state,
    days: {
      ...state.days,
      [dateKey]: {
        data: {
          rating: edit.rating !== undefined ? edit.rating : day.rating,
          values: { ...day.values, ...edit.values },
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

async function save(dateKey: string) {
  const pending = pendings.get(dateKey);
  const day = state.days[dateKey]?.data;
  if (!pending?.changed || !day) return;
  // 同じ日の保存は追い越させず、完了後に残りの変更をまとめて送る。
  if (pending.saving) {
    pending.queued = true;
    return;
  }

  clearTimeout(pending.timer);
  const sent = [...pending.dirty];
  pending.dirty = new Set();
  pending.changed = false;
  pending.saving = true;
  setStatus(dateKey, "saving");

  const result = await saveDiaryEntry({
    dateKey,
    rating: day.rating,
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

/** テスト用: モジュールの状態を初期化する。 */
export function resetDiaryStore() {
  pendings.forEach((p) => clearTimeout(p.timer));
  pendings.clear();
  loading.clear();
  lastFetchedAt = 0;
  setState(EMPTY);
}
