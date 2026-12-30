"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export const DAILY_MESSAGE_ID = "daily-message";
export const DAILY_MESSAGE_STORAGE_KEY = "daily-message-shown";

/**
 * その日まだ出していなければ、言葉を全画面に出す（見た目と時間は globals.css の .daily-message）。
 * 描画前に動かすため、この関数は文字列にして HTML に埋め込む。外の変数や import を参照しないこと。
 */
export function showDailyMessage(id: string, storageKey: string) {
  try {
    // ログイン画面と、AI の回答を開いた画面では出さない（次に開いた画面で出す）。
    if (/^\/(login|reflection)(\/|$)/.test(location.pathname)) return;
    // 日本時間の朝 4 時を 1 日の始まりとする（0 時を過ぎて書いている途中には出さない）。
    const day = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (localStorage.getItem(storageKey) === day) return;
    localStorage.setItem(storageKey, day);
    document.getElementById(id)?.setAttribute("data-show", "");
  } catch {
    // 保存できない環境では、開くたびに出てしまわないよう何もしない。
  }
}

const show = () => showDailyMessage(DAILY_MESSAGE_ID, DAILY_MESSAGE_STORAGE_KEY);

/** 毎日最初に開いたときだけ、いつもの画面の前に出す言葉。押すと飛ばせる。 */
export function DailyMessage() {
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const hide = () => ref.current?.removeAttribute("data-show");

  // 読み込み直後は下の script が先に出している。ここではログイン後の画面移動と、
  // 開いたままのアプリに翌日戻ってきたときを受け持つ。
  useEffect(show, [pathname]);
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") show();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  return (
    <>
      <div
        ref={ref}
        id={DAILY_MESSAGE_ID}
        className="daily-message"
        onClick={hide}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget) hide();
        }}
        suppressHydrationWarning // data-show は script が付ける
      >
        <p lang="en" className="text-[28px] leading-11 tracking-wide text-zinc-50 md:text-4xl md:leading-14">
          Make each day
          <br />
          your masterpiece.
        </p>
        <p className="text-sm leading-7 tracking-widest text-zinc-400">
          一日一日を、
          <br />
          自分の最高傑作にしなさい
        </p>
      </div>
      <script
        // ブラウザ側の描画では実行されず React が警告するため、種類を変えておく。
        type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: `(${showDailyMessage.toString()})("${DAILY_MESSAGE_ID}","${DAILY_MESSAGE_STORAGE_KEY}")`,
        }}
      />
    </>
  );
}
