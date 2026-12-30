"use client";

import { useState, useTransition } from "react";
import {
  createNotification,
  deleteNotification,
  updateNotification,
  type ActionResult,
} from "@/lib/notification/actions";
import {
  MAX_MESSAGE_LENGTH,
  type NotificationInput,
  type NotificationRow,
} from "@/lib/notification/types";
import { Switch } from "./PushToggle";

const NEW: NotificationInput = { message: "", time: "22:00", enabled: true };

/** 通知（文言＋時刻）の一覧と追加・編集・削除。 */
export function NotificationList({ notifications }: { notifications: NotificationRow[] }) {
  // 編集中の行（"new" は追加フォーム）。
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xs text-zinc-500">届ける通知</h2>

      {notifications.length === 0 && editing !== "new" && (
        <p className="text-sm text-zinc-500">まだ通知がありません。</p>
      )}

      {notifications.length > 0 && (
        <ul className="flex flex-col gap-2">
          {notifications.map((n) => (
            <li key={n.id} className="panel">
              {editing === n.id ? (
                <Editor
                  initial={n}
                  onSubmit={(input) => updateNotification(n.id, input)}
                  // 未記入の知らせは文言が決まっていて、消さずにオフにする。
                  fixedMessage={n.kind === "MISSED_DAY"}
                  onDelete={n.kind === "MISSED_DAY" ? undefined : () => deleteNotification(n.id)}
                  onClose={() => setEditing(null)}
                />
              ) : (
                <Row notification={n} onEdit={() => setEditing(n.id)} />
              )}
            </li>
          ))}
        </ul>
      )}

      {editing === "new" ? (
        <div className="panel">
          <Editor initial={NEW} onSubmit={createNotification} onClose={() => setEditing(null)} />
        </div>
      ) : (
        <button
          onClick={() => setEditing("new")}
          className="self-start btn"
        >
          ＋ 通知を追加
        </button>
      )}
    </section>
  );
}

function Row({ notification: n, onEdit }: { notification: NotificationRow; onEdit: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle(enabled: boolean) {
    setError(null);
    startTransition(async () => {
      const r = await updateNotification(n.id, { message: n.message, time: n.time, enabled }).catch(
        () => FAILED,
      );
      if (!r.ok) setError(r.error);
    });
  }

  return (
    <div className="flex items-center gap-4">
      <button
        onClick={onEdit}
        aria-label={`${n.time} の通知を編集`}
        className={`flex min-w-0 flex-1 flex-col gap-0.5 text-left ${n.enabled ? "" : "opacity-50"}`}
      >
        <span className="text-lg tabular-nums">{n.time}</span>
        <span className="whitespace-pre-line break-words text-sm text-zinc-400">{n.message}</span>
        {error && <span className="text-xs text-red-400">{error}</span>}
      </button>
      <Switch
        label={`${n.time} の通知`}
        checked={n.enabled}
        disabled={isPending}
        onChange={toggle}
      />
    </div>
  );
}

const FAILED: ActionResult = { ok: false, error: "保存に失敗しました" };

function Editor({
  initial,
  fixedMessage,
  onSubmit,
  onDelete,
  onClose,
}: {
  initial: NotificationInput;
  fixedMessage?: boolean;
  onSubmit: (input: NotificationInput) => Promise<ActionResult>;
  onDelete?: () => Promise<ActionResult>;
  onClose: () => void;
}) {
  const [message, setMessage] = useState(initial.message);
  const [time, setTime] = useState(initial.time);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const r = await action().catch(() => FAILED);
      if (r.ok) onClose();
      else setError(r.error);
    });
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => onSubmit({ message, time, enabled: initial.enabled }));
      }}
    >
      <label className="flex items-center gap-3 text-xs text-zinc-500">
        時刻
        <input
          type="time"
          required
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="field text-base text-zinc-100"
        />
      </label>
      {fixedMessage ? (
        <p className="text-sm text-zinc-400">{message}</p>
      ) : (
        <label className="flex flex-col gap-1.5 text-xs text-zinc-500">
          文言
          <textarea
            required
            rows={2}
            maxLength={MAX_MESSAGE_LENGTH}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="例: 今日の日記を書こう"
            className="w-full field text-zinc-100"
          />
        </label>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="btn"
        >
          {isPending ? "保存中…" : "保存"}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={isPending}
          className="px-2 py-2 text-sm text-zinc-400 hover:text-zinc-100"
        >
          キャンセル
        </button>
        {onDelete && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              if (confirm("この通知を削除しますか？")) run(onDelete);
            }}
            className="ml-auto px-2 py-2 text-sm text-red-400 hover:text-red-300"
          >
            削除
          </button>
        )}
      </div>
    </form>
  );
}
