"use client";

import { useSearchParams } from "next/navigation";
import { ReflectionAnswer } from "./ReflectionAnswer";

/**
 * ショートカットから戻ってきたときに Claude の回答を表示する。
 * 回答は URL の result に入って届く（失敗時は errorMessage）。
 */
export function ReflectionResult() {
  const params = useSearchParams();
  const answer = params.get("result")?.trim();
  const error = params.get("errorMessage")?.trim();

  if (answer) return <ReflectionAnswer text={answer} />;
  return (
    <p className="text-sm leading-relaxed text-zinc-400">
      {error ? `ショートカットでエラーが起きました: ${error}` : "回答を受け取れませんでした。"}
    </p>
  );
}
