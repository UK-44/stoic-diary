"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { evaluate, getServerState, getState, subscribe } from "./diary-store";

/** その日の記録を AI に評価させるボタン。結果はその日の一番上（EvaluationCard）に出る。 */
export function EvaluateButton({ dateKey, ready }: { dateKey: string; ready: boolean }) {
  const router = useRouter();
  const { days, evaluating } = useSyncExternalStore(subscribe, getState, getServerState);
  const { running, error } = evaluating[dateKey] ?? { running: false, error: null };
  const evaluated = !!days[dateKey]?.data?.evaluation;

  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => void (shown.current = false);
  }, []);

  async function handle() {
    if (!(await evaluate(dateKey))) return;
    // 待っている間に別の日へ移っていたら、見ている画面は動かさない。
    if (shown.current) window.scrollTo({ top: 0, behavior: "smooth" });
    router.refresh(); // ブラウザが保持している Review などの古い内容を捨てる
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handle}
        disabled={!ready || running}
        className="btn-quiet w-full py-4"
      >
        {running ? "評価しています…" : evaluated ? "もう一度 AI評価" : "AI評価"}
      </button>
      {!ready && (
        <p className="text-center text-xs text-zinc-500">習慣かメモを書くと評価できます。</p>
      )}
      {error && (
        <p role="alert" className="text-center text-xs text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
