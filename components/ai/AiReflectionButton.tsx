"use client";

import { useState } from "react";
import { askClaude, type ReflectionResult } from "@/lib/ai/reflection";

const RESULT_LABELS: Record<ReflectionResult, string> = {
  shortcut: "✓ ショートカットで Claude に送ります",
  copied: "✓ プロンプトをコピーしました（貼り付けて送信）",
  failed: "コピーできませんでした。もう一度押してください",
};

/**
 * 「AI振り返り」ボタン。クリックするとプロンプト全文を Claude に渡す（渡し方は askClaude を参照）。
 * - prompt: 静的なプロンプト（サーバーで組み立て済みの場合）
 * - buildPrompt: クリック時に最新の入力状態からプロンプトを組み立てる場合
 */
export function AiReflectionButton({
  prompt,
  buildPrompt,
}: {
  prompt?: string;
  buildPrompt?: () => string;
}) {
  const [result, setResult] = useState<ReflectionResult | null>(null);

  async function handle() {
    const p = buildPrompt ? buildPrompt() : (prompt ?? "");
    if (!p.trim()) return;
    setResult(await askClaude(p));
    setTimeout(() => setResult(null), 2500);
  }

  return (
    <button
      type="button"
      onClick={handle}
      className="flex w-full items-center justify-center gap-2 rounded-full border border-zinc-700 bg-zinc-900 px-6 py-2.5 text-sm font-medium text-zinc-100 transition-colors hover:border-zinc-500 hover:bg-zinc-800"
    >
      {result ? RESULT_LABELS[result] : "✨ AI振り返り"}
    </button>
  );
}
