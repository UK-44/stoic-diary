import type { Metadata, Viewport } from "next";
import "./globals.css";
import { DailyMessage } from "@/components/daily/DailyMessage";
import { AppNav } from "@/components/nav/AppNav";

export const metadata: Metadata = {
  title: "Stoic Diary",
  description: "Notion から移行した自分専用の日記アプリ",
};

// スマホで表示倍率を 100% 固定にし、入力フォーム（input/textarea/contenteditable）に
// フォーカスしても iOS が自動ズームしないようにする。
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

// ここで Cookie や DB を読むと全ページの表示がそれを待つため、レイアウトは静的に保つ。
// 認証は proxy.ts と、データを読む各ページ・Server Action 側で行う。
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full bg-zinc-950 text-zinc-100">
        <DailyMessage />
        <div className="flex min-h-screen">
          <AppNav />
          {/* スマホは下部タブ分の余白を確保 */}
          <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-28 pt-10 md:px-8 md:pb-12">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
